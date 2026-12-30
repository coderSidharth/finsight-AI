export function isINR(currency?: string | null) {
  const code = currency?.trim().toUpperCase();
  return code === 'INR' || code === '₹';
}
