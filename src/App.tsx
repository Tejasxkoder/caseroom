import { BRAND } from './brand';

export default function App() {
  return (
    <main style={{ padding: 32 }}>
      <p className="eyebrow">{BRAND.kind}</p>
      <h1 className="display" style={{ fontSize: 48 }}>
        {BRAND.split[0]}
        <span style={{ color: 'var(--accent-ink)' }}>{BRAND.split[1]}</span>
      </h1>
      <p className="muted">{BRAND.pitch}</p>
    </main>
  );
}
