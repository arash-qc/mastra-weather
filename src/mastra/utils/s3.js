export const normalizeFileNameForS3 = (name) => {
  if (typeof name !== 'string' || !name.trim()) throw new Error('normalizeFileNameForS3: name must be a non-empty string');
  const base = name.replace(/\\/g, '/').split('/').pop().trim().toLowerCase().normalize('NFKD');
  return (base.replace(/[^\w.\-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'file').slice(0, 200);
};
