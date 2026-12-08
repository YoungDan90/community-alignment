// Renders a policy body written as plain text:
//   "## Heading", "- bullet", blank line between paragraphs.
// Built from React elements (never innerHTML), so policy text can't inject markup.
export default function PolicyText({ body }: { body: string }) {
  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];
  let key = 0;
  const flush = () => {
    if (bullets.length) {
      blocks.push(<ul key={key++} className="pp-policy-list">{bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>);
      bullets = [];
    }
  };
  for (const raw of body.replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (line.startsWith('- ')) { bullets.push(line.slice(2)); continue; }
    flush();
    if (!line) continue;
    if (line.startsWith('## ')) blocks.push(<h2 key={key++} className="pp-policy-h">{line.slice(3)}</h2>);
    else if (/^DRAFT\b/.test(line)) blocks.push(<p key={key++} className="pp-alert" style={{ marginBottom: 20 }}>{line}</p>);
    else blocks.push(<p key={key++} className="pp-policy-p">{line}</p>);
  }
  flush();
  return <div className="pp-policy">{blocks}</div>;
}
