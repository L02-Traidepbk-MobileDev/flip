import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

const DEMO_USERS = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    phone: "+84900000001",
    name: "An",
    bio: "Thích cà phê chậm và đọc sách cuối tuần",
    interests: ["Cà phê", "Ảnh film"],
    lookingFor: "Bạn cùng gu cà phê gần đây",
    caption: "Có ai đang uống cà phê ở đây không? ☕",
    asset: "step2.png",
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    phone: "+84900000002",
    name: "Bình",
    bio: "Sinh viên mê nhiếp ảnh và nhạc indie",
    interests: ["Nhạc live", "Du lịch"],
    lookingFor: "Tìm bạn học nhóm hoặc trò chuyện",
    caption: "Góc này ánh sáng đẹp quá nè 📸",
    asset: "step3.png",
  },
  {
    id: "00000000-0000-4000-8000-000000000004",
    phone: "+84900000004",
    name: "Minh",
    bio: "Chạy bộ sáng và thích khám phá quán mới",
    interests: ["Chạy bộ", "Mèo"],
    lookingFor: "Kết nối mới gần khu vực này",
    caption: "Trốn deadline một xíu ở đây 😅",
    asset: "welcome.png",
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    phone: "+84900000003",
    name: "Chi",
    bio: "Thích nhạc lofi và mèo",
    interests: ["Cà phê", "Mèo"],
    lookingFor: "Nói chuyện thật và hẹn cà phê",
    caption: "Chiều nay trời mát ghê ✨",
    asset: "step2.png",
  },
];

const DEMO_IDS = DEMO_USERS.map((u) => u.id);

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const backendRoot = process.cwd();
  const storageDir = path.resolve(process.env.STORAGE_DIR ?? path.join(backendRoot, "storage"));
  const momentsDir = path.join(storageDir, "moments");
  fs.mkdirSync(momentsDir, { recursive: true });

  try {
    // 1. Find the real signed-in user (preferring one with an active check-in).
    const { rows: realUsers } = await pool.query(
      `SELECT u.user_id, u.display_name, c.check_in_id, c.location_id,
              l.name AS location_name, l.latitude::double precision AS lat, l.longitude::double precision AS lon
         FROM users u
         LEFT JOIN check_ins c
           ON c.user_id = u.user_id AND c.status = 'ACTIVE'
         LEFT JOIN locations l
           ON l.location_id = c.location_id
        WHERE u.user_id <> ALL($1::uuid[])
        ORDER BY (c.check_in_id IS NOT NULL) DESC, u.updated_at DESC, u.created_at DESC
        LIMIT 1`,
      [DEMO_IDS],
    );

    const target = realUsers[0];
    if (!target) {
      console.error("Không tìm thấy tài khoản thật nào trong bảng users. Hãy đăng nhập trên app trước.");
      process.exitCode = 1;
      return;
    }

    let locationId = target.location_id;
    let locationName = target.location_name;
    let lat = target.lat;
    let lon = target.lon;

    if (!locationId) {
      const { rows: locs } = await pool.query(
        `SELECT location_id, name, latitude::double precision AS lat, longitude::double precision AS lon
           FROM locations WHERE is_active
          ORDER BY created_at DESC LIMIT 1`,
      );
      if (!locs[0]) {
        console.error("Không có địa điểm nào trong bảng locations.");
        process.exitCode = 1;
        return;
      }
      locationId = locs[0].location_id;
      locationName = locs[0].name;
      lat = locs[0].lat;
      lon = locs[0].lon;
    }

    console.log(`Target user: ${target.display_name} (${target.user_id})`);
    console.log(`Target venue: ${locationName} (${locationId}) [${lat}, ${lon}]`);

    // 2. Copy sample images into backend/storage/moments/ so GET /api/v1/media/moments/... serves them.
    const copiedImages = new Map();
    for (const demo of DEMO_USERS) {
      const srcPath = path.resolve(backendRoot, "..", "mobile", "assets", "auth", demo.asset);
      const fileName = `${demo.id}.png`;
      const destPath = path.join(momentsDir, fileName);
      fs.copyFileSync(srcPath, destPath);
      const size = fs.statSync(destPath).size;
      copiedImages.set(demo.id, { key: `moments/${fileName}`, size });
    }

    // 3. Upsert demo users.
    for (const demo of DEMO_USERS) {
      await pool.query(
        `INSERT INTO users (user_id, phone, display_name, bio, interests, looking_for)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (user_id) DO UPDATE
           SET display_name = EXCLUDED.display_name,
               bio = EXCLUDED.bio,
               interests = EXCLUDED.interests,
               looking_for = EXCLUDED.looking_for,
               restricted_at = NULL`,
        [demo.id, demo.phone, demo.name, demo.bio, demo.interests, demo.lookingFor],
      );
    }

    // 4. Clean previous demo check-ins/interactions/blocks with target so script is re-runnable.
    await pool.query(
      `DELETE FROM user_blocks
        WHERE (blocker_id = $1 AND blocked_id = ANY($2::uuid[]))
           OR (blocked_id = $1 AND blocker_id = ANY($2::uuid[]))`,
      [target.user_id, DEMO_IDS],
    );

    const demoCheckins = new Map();
    const demoMoments = new Map();

    for (const demo of DEMO_USERS) {
      // End any old active check-ins for this demo user.
      await pool.query(
        `UPDATE check_ins
            SET status = 'ENDED', ended_at = GREATEST(NOW(), started_at), end_reason = 'CANCELLED'
          WHERE user_id = $1 AND status = 'ACTIVE'`,
        [demo.id],
      );

      const { rows: ciRows } = await pool.query(
        `INSERT INTO check_ins (user_id, location_id, status)
         VALUES ($1, $2, 'ACTIVE')
         RETURNING check_in_id`,
        [demo.id, locationId],
      );
      const checkInId = ciRows[0].check_in_id;
      demoCheckins.set(demo.id, checkInId);

      const img = copiedImages.get(demo.id);
      const { rows: mRows } = await pool.query(
        `INSERT INTO moments (
           check_in_id, user_id, image_url, image_mime_type, image_size_bytes,
           caption, verified_latitude, verified_longitude, gps_accuracy_meters,
           distance_meters, location_verified_at, status, published_at, expires_at
         )
         VALUES (
           $1, $2, $3, 'image/png', $4,
           $5, $6, $7, 8.5,
           12.0, NOW(), 'ACTIVE', NOW(), NOW() + INTERVAL '2 hours'
         )
         RETURNING moment_id`,
        [checkInId, demo.id, img.key, img.size, demo.caption, lat, lon],
      );
      demoMoments.set(demo.id, mRows[0].moment_id);
    }

    // Ensure target user also has an active check-in & moment at this location if missing.
    let targetCheckInId = target.check_in_id;
    let targetMomentId = null;
    if (targetCheckInId) {
      const { rows: tm } = await pool.query(
        `SELECT moment_id FROM moments
          WHERE check_in_id = $1 AND status = 'ACTIVE' AND expires_at > NOW()
          ORDER BY published_at DESC LIMIT 1`,
        [targetCheckInId],
      );
      targetMomentId = tm[0]?.moment_id ?? null;
    }

    if (!targetCheckInId || !targetMomentId) {
      if (targetCheckInId) {
        await pool.query(
          `UPDATE check_ins
              SET status = 'ENDED', ended_at = GREATEST(NOW(), started_at), end_reason = 'CANCELLED'
            WHERE check_in_id = $1 AND status = 'ACTIVE'`,
          [targetCheckInId],
        );
      }
      const { rows: newCi } = await pool.query(
        `INSERT INTO check_ins (user_id, location_id, status)
         VALUES ($1, $2, 'ACTIVE')
         RETURNING check_in_id`,
        [target.user_id, locationId],
      );
      targetCheckInId = newCi[0].check_in_id;

      const sampleImg = copiedImages.get(DEMO_USERS[0].id);
      const { rows: newM } = await pool.query(
        `INSERT INTO moments (
           check_in_id, user_id, image_url, image_mime_type, image_size_bytes,
           caption, verified_latitude, verified_longitude, gps_accuracy_meters,
           distance_meters, location_verified_at, status, published_at, expires_at
         )
         VALUES (
           $1, $2, $3, 'image/png', $4,
           'Check-in test!', $5, $6, 9.0,
           10.0, NOW(), 'ACTIVE', NOW(), NOW() + INTERVAL '2 hours'
         )
         RETURNING moment_id`,
        [targetCheckInId, target.user_id, sampleImg.key, sampleImg.size, lat, lon],
      );
      targetMomentId = newM[0].moment_id;
    }

    // 5. Make "An" already LIKE target's Moment -> liking An back triggers an instant real Match!
    const anId = DEMO_USERS[0].id;
    const anCheckInId = demoCheckins.get(anId);
    await pool.query(
      `INSERT INTO likes (liker_id, liker_check_in_id, liked_user_id, liked_check_in_id, source_moment_id, status)
       VALUES ($1, $2, $3, $4, $5, 'PENDING')
       ON CONFLICT (liker_check_in_id, liked_check_in_id) DO UPDATE SET status = 'PENDING'`,
      [anId, anCheckInId, target.user_id, targetCheckInId, targetMomentId],
    );
    await pool.query(
      `INSERT INTO notifications (user_id, type, text, actor_user_id, check_in_id, moment_id)
       VALUES ($1, 'LIKE', 'Có người vừa thích khoảnh khắc của bạn tại ' || $2 || '.', $3, $4, $5)`,
      [target.user_id, locationName, anId, anCheckInId, demoMoments.get(anId)],
    );

    // 6. Create an active Match + real Messages with "Chi" so Chat / Report User / Block / Unmatch work right away!
    const chiId = DEMO_USERS[3].id;
    const chiCheckInId = demoCheckins.get(chiId);
    const [u1, c1, u2, c2] =
      target.user_id < chiId
        ? [target.user_id, targetCheckInId, chiId, chiCheckInId]
        : [chiId, chiCheckInId, target.user_id, targetCheckInId];

    // End any previous match with Chi to avoid duplicates, then create a fresh active one.
    await pool.query(
      `UPDATE matches
          SET ended_at = GREATEST(NOW(), matched_at), end_reason = 'UNMATCH'
        WHERE ended_at IS NULL
          AND ((user_1_id = $1 AND user_2_id = $2) OR (user_1_id = $2 AND user_2_id = $1))`,
      [target.user_id, chiId],
    );

    const { rows: matchRows } = await pool.query(
      `INSERT INTO matches (user_1_id, user_1_check_in_id, user_2_id, user_2_check_in_id, location_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING match_id`,
      [u1, c1, u2, c2, locationId],
    );
    const matchId = matchRows[0].match_id;

    // Mark Chi's moment as interacted so Chi doesn't also appear in Discovery deck.
    await pool.query(
      `INSERT INTO moment_interactions (actor_user_id, target_moment_id, action_type)
       VALUES ($1, $2, 'LIKE')
       ON CONFLICT (actor_user_id, target_moment_id) DO NOTHING`,
      [target.user_id, demoMoments.get(chiId)],
    );

    await pool.query(
      `INSERT INTO messages (match_id, sender_id, client_message_id, content, sent_at)
       VALUES
         ($1, $2, $4, $5, NOW() - INTERVAL '6 minutes'),
         ($1, $3, $6, 'Chào Chi! Mình cũng vừa check-in ở đây nè', NOW() - INTERVAL '4 minutes'),
         ($1, $2, $7, 'Hôm nay bạn đi một mình hay với bạn vậy?', NOW() - INTERVAL '1 minute')`,
      [
        matchId,
        chiId,
        target.user_id,
        randomUUID(),
        `Chào bạn, mình cũng đang ở ${locationName} nè!`,
        randomUUID(),
        randomUUID(),
      ],
    );

    await pool.query(
      `INSERT INTO notifications (user_id, type, text, actor_user_id, match_id)
       VALUES ($1, 'MATCH', 'Bạn và Chi đã Match! Bắt đầu trò chuyện ngay nhé.', $2, $3)`,
      [target.user_id, chiId, matchId],
    );

    console.log("Seed thành công!");
    console.log("- Discovery: 3 Moment đang hoạt động tại", locationName, "(An đã Like bạn -> Like lại sẽ Match ngay; Bình & Minh để test Like/Pass/Báo cáo Moment)");
    console.log("- Chat: 1 cuộc trò chuyện đang hoạt động với Chi (matchId:", matchId, ") kèm 3 tin nhắn -> test Chat, Báo cáo user, Chặn, Bỏ Match");
    console.log("- Thông báo: thêm thông báo Like mới và Match mới.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exitCode = 1;
});
