export function initials(p) {
  const n = (p?.full_name || p?.email || '?').trim().split(/\s+/);
  return ((n[0]?.[0] || '') + (n[1]?.[0] || '')).toUpperCase() || '?';
}

export function Avatar({ profile, size = 36, src }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };
  const url = src ?? profile?.avatar_url;
  return url
    ? <img className="avatar" src={url} alt="" style={style} />
    : <span className="avatar avatar-empty" style={style}>{initials(profile)}</span>;
}
