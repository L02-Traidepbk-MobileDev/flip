import { unmatch } from "@/features/moderation/connection-service";
import { requireUser } from "@/lib/auth";
import { isUuid, notFound, publicOrigin, route } from "@/lib/http";
import { getMatch } from "@/features/matches/service";

type Context = {
  params: Promise<{ matchId: string }>;
};

/**
 * GET /api/v1/matches/{matchId}
 * View an active Match only as an authorized participant.
 */
export const GET = route(
  async (request, context: Context) => {
    const user = await requireUser(request);
    const { matchId } = await context.params;

    if (!isUuid(matchId)) {
      throw notFound();
    }

    const match = await getMatch(
      user.userId,
      matchId,
      publicOrigin(request),
    );

    return Response.json(match);
  },
);

/** UC-18: End a Match for both participants. */
export const DELETE = route(
  async (
    request,
    context: {
      params: Promise<{ matchId: string }>;
    },
  ) => {
    const user = await requireUser(request);

    const { matchId } = await context.params;

    if (!isUuid(matchId)) throw notFound();

    await unmatch(
      user.userId,
      matchId.toLowerCase(),
    );

    return new Response(null, { status: 204 });
  },
);
