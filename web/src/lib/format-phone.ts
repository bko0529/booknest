// 01012345678 → 010-1234-5678, 021234567 → 02-123-4567
export const formatPhone = (phone: string) => phone.replace(/^(02|\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3");
