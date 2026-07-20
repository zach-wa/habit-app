// Case-insensitive fuzzy habit-name matching for the Siri endpoint (brief
// §2: "habit: <name, case-insensitive fuzzy match>"). Exact match wins
// immediately; otherwise a unique substring match; otherwise the closest
// name by edit distance, within a length-scaled threshold — loose enough
// to forgive a dictation slip ("brush teath"), not so loose it guesses
// wrong between two dissimilar habits.

function normalize(s: string): string {
  return s.trim().toLowerCase();
}

function levenshtein(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp[a.length][b.length];
}

export interface NamedHabit {
  id: string;
  name: string;
}

export function matchHabitName<T extends NamedHabit>(query: string, habits: T[]): T | null {
  const q = normalize(query);
  if (!q || habits.length === 0) return null;

  const exact = habits.find((h) => normalize(h.name) === q);
  if (exact) return exact;

  const substringMatches = habits.filter((h) => {
    const n = normalize(h.name);
    return n.includes(q) || q.includes(n);
  });
  if (substringMatches.length === 1) return substringMatches[0];
  if (substringMatches.length > 1) return null; // ambiguous — don't guess between two real candidates

  let best: T | null = null;
  let bestDistance = Infinity;
  for (const h of habits) {
    const d = levenshtein(normalize(h.name), q);
    if (d < bestDistance) {
      bestDistance = d;
      best = h;
    }
  }
  const threshold = Math.max(2, Math.floor(q.length * 0.4));
  return best && bestDistance <= threshold ? best : null;
}
