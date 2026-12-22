import { randomUUID } from "node:crypto";
import { withTransaction } from "@/lib/database";
import { RULES } from "@/lib/env";
import { ApiError, validationError, type ErrorDetail } from "@/lib/http";
import type { PhotoType } from "@/lib/images";
import { deleteObject, isValidStorageKey, saveObject } from "@/lib/storage";
import { parseDisplayName, serializeMe, USER_COLUMNS, type UserRow } from "@/features/auth/service";

/*
 * PATCH /users/me (UC-14). Only the fields sent change, all in one update:
 * invalid data returns 422 naming every field to fix and changes nothing.
 * Limits from rule D4: nickname 2-30, bio 0-160, at most 5 interests.
 */

export const BIO_MAX_CHARS = 160;
export const INTEREST_MAX_CHARS = 30;
/** "Đang tìm" has no limit of its own in the contract; this only stops abuse. */
export const LOOKING_FOR_MAX_CHARS = 200;
export const INTERESTS_MAX = 5;

export type ProfileChanges = {
  displayName?: string;
  bio?: string | null;
  interests?: string[];
  lookingFor?: string | null;
};

const length = (value: string) => [...value].length;

/** Optional text: undefined = not sent, "" or null = clear it. */
function optionalText(value: unknown, field: string, max: number, details: ErrorDetail[]) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") {
    details.push({ field, issue: "phải là chuỗi hoặc null" });
    return undefined;
  }
  const text = value.trim();
  if (length(text) > max) {
    details.push({ field, issue: `tối đa ${max} ký tự` });
    return undefined;
  }
  return text.length > 0 ? text : null;
}

/** Checks every field and throws one 422 that lists all problems. */
export function parseProfileChanges(body: Record<string, unknown>): ProfileChanges {
  const details: ErrorDetail[] = [];
  const changes: ProfileChanges = {};

  if (body.displayName !== undefined) {
    try {
      const name = parseDisplayName(body.displayName);
      if (name === null) {
        details.push({ field: "displayName", issue: "không được để trống" });
      } else {
        changes.displayName = name;
      }
    } catch {
      details.push({
        field: "displayName",
        issue: `phải dài ${RULES.displayNameMinChars}–${RULES.displayNameMaxChars} ký tự`,
      });
    }
  }

  const bio = optionalText(body.bio, "bio", BIO_MAX_CHARS, details);
  if (bio !== undefined) changes.bio = bio;

  const lookingFor = optionalText(body.lookingFor, "lookingFor", LOOKING_FOR_MAX_CHARS, details);
  if (lookingFor !== undefined) changes.lookingFor = lookingFor;

  if (body.interests !== undefined) {
    const raw = body.interests;
    if (!Array.isArray(raw) || raw.some((item) => typeof item !== "string")) {
      details.push({ field: "interests", issue: "phải là danh sách chuỗi" });
    } else {
      // Trim, drop empty items and duplicates (ignoring case), keep the order.
      const seen = new Set<string>();
      const interests: string[] = [];
      for (const item of raw as string[]) {
        const tag = item.trim();
        if (!tag || seen.has(tag.toLowerCase())) continue;
        seen.add(tag.toLowerCase());
        interests.push(tag);
      }
      if (interests.length > INTERESTS_MAX) {
        details.push({ field: "interests", issue: `tối đa ${INTERESTS_MAX} mục` });
      } else if (interests.some((tag) => length(tag) > INTEREST_MAX_CHARS)) {
        details.push({ field: "interests", issue: `mỗi mục tối đa ${INTEREST_MAX_CHARS} ký tự` });
      } else {
        changes.interests = interests;
      }
    }
  }

  if (details.length > 0) {
    throw validationError(details, "Hồ sơ chưa hợp lệ. Hãy sửa các trường được đánh dấu.");
  }
  return changes;
}

/**
 * Saves the changes and, when given, the new avatar. The new photo is written
 * before the update and removed again if the update fails; the old photo is
 * removed only after the update has committed.
 */
export async function updateProfile(input: {
  userId: string;
  changes: ProfileChanges;
  avatar: { bytes: Uint8Array; type: PhotoType } | null;
  origin: string;
}) {
  const { changes } = input;
  const sets: string[] = [];
  const values: unknown[] = [input.userId];
  const set = (column: string, value: unknown) => {
    values.push(value);
    sets.push(`${column} = $${values.length}`);
  };

  if (changes.displayName !== undefined) set("display_name", changes.displayName);
  if (changes.bio !== undefined) set("bio", changes.bio);
  if (changes.interests !== undefined) set("interests", changes.interests);
  if (changes.lookingFor !== undefined) set("looking_for", changes.lookingFor);

  let newAvatarKey: string | null = null;
  if (input.avatar) {
    newAvatarKey = `avatars/${randomUUID()}.${input.avatar.type.extension}`;
    await saveObject(newAvatarKey, input.avatar.bytes);
    set("avatar_url", newAvatarKey);
  }

  let oldAvatar: string | null = null;
  let user: UserRow;
  try {
    user = await withTransaction(async (client) => {
      const { rows: current } = await client.query<{ avatar_url: string | null }>(
        "SELECT avatar_url FROM users WHERE user_id = $1 FOR UPDATE",
        [input.userId],
      );
      if (!current[0]) throw new ApiError(401, "UNAUTHENTICATED", "Cần đăng nhập để tiếp tục.");
      oldAvatar = current[0].avatar_url;

      const { rows } = await client.query<UserRow>(
        sets.length > 0
          ? `UPDATE users SET ${sets.join(", ")} WHERE user_id = $1 RETURNING ${USER_COLUMNS}`
          : `SELECT ${USER_COLUMNS} FROM users WHERE user_id = $1`,
        values.slice(0, sets.length > 0 ? values.length : 1),
      );
      return rows[0];
    });
  } catch (error) {
    if (newAvatarKey) await deleteObject(newAvatarKey).catch(() => {});
    throw error;
  }

  if (newAvatarKey && oldAvatar && oldAvatar !== newAvatarKey && isValidStorageKey(oldAvatar)) {
    await deleteObject(oldAvatar).catch((error) => console.warn("Could not delete old avatar", error));
  }
  return serializeMe(user, input.origin);
}
