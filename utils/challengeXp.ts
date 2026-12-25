/**
 * The XP that solving a coding challenge credits. The server writes it to the skills of the
 * challenge: without a skill, or once the coding challenge is retired, it credits none.
 * Both arrive separately into state shared between pages, so they also have to belong together.
 */
export function creditedXp(challenge: any, codingChallenge: any): number {
  if (!challenge?.skills?.length || codingChallenge?.task_id !== challenge.id) return 0;
  return codingChallenge.retired ? 0 : (codingChallenge.xp ?? 0);
}
