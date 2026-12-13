export function generateRandomIds(count: number) {
  const ids = [];
  for (let i = 0; i < count; i++) {
    ids.push(crypto.randomUUID());
  }
  return ids;
}