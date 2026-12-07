/**
 * A skill as people say it (#73 H4): "Python", not "Python (Programming
 * Language)". The taxonomy's bracket tells two skills of one name apart; on a
 * card it is noise. Display only: keys, links and matching keep the full name.
 */
export function plainSkill(name: string): string {
  const plain = name.replace(/\s*\([^()]*\)\s*$/, "").trim()
  return plain || name
}
