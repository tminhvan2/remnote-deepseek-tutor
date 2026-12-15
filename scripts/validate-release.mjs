import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function repositoryPath(manifest) {
  let url;
  try { url = new URL(manifest.repoUrl); } catch { throw new Error('repoUrl phải là URL GitHub public của bạn.'); }
  const parts = url.pathname.replace(/\/$/, '').replace(/\.git$/, '').split('/').filter(Boolean);
  if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.username || url.password || url.search || url.hash || parts.length !== 2 || !parts.every(p => /^[a-z0-9_.-]+$/i.test(p))) throw new Error('repoUrl phải có dạng https://github.com/OWNER/REPO.');
  if (parts[0].toLowerCase() === 'remnoteio' && /^remnote-plugin-template(?:-react)?$/i.test(parts[1])) throw new Error('Không thể đóng gói để upload: repoUrl vẫn là repository template RemNote. Cần repo public riêng chứa mã nguồn plugin.');
  return parts.join('/');
}

export async function validateRelease(manifest, fetchImpl = fetch) {
  const repo = repositoryPath(manifest);
  const response = await fetchImpl(`https://api.github.com/repos/${repo}`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'remnote-deepseek-tutor-build' }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Không xác minh được repo GitHub public (${response.status}): ${repo}. Repo phải tồn tại và truy cập công khai trước khi upload.`);
  const data = await response.json();
  if (data.private !== false || data.full_name?.toLowerCase() !== repo.toLowerCase()) throw new Error('Repo GitHub phải public và khớp repoUrl.');
  console.log(`Release repository: https://github.com/${repo} (public)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await validateRelease(JSON.parse(readFileSync('public/manifest.json', 'utf8'))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
