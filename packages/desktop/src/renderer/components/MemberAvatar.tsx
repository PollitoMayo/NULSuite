/** Avatar de un miembro del guild; sin imagen, muestra la inicial. */
export default function MemberAvatar({ p, size }: { p: { displayName: string; avatarUrl: string | null }; size: number }) {
  const style = { width: size, height: size, borderRadius: "50%", flexShrink: 0 } as const;
  if (p.avatarUrl) return <img src={p.avatarUrl} alt="" style={style} />;
  return (
    <span
      aria-hidden
      style={{
        ...style, display: "inline-flex", alignItems: "center", justifyContent: "center",
        background: "var(--surface-hover)", fontSize: size * 0.45, fontWeight: 700,
      }}
    >
      {p.displayName.charAt(0).toUpperCase()}
    </span>
  );
}
