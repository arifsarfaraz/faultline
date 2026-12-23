/** On the public demo only, so nobody takes it for the app itself. */
export function DemoNote() {
  return (
    <aside className="demo-note" aria-label="About this demo">
      This is a demo: what you do here is gone after a reload. The full app runs
      in Microsoft Fabric.{' '}
      <a href="https://github.com/arifsarfaraz/faultline">Code on GitHub</a>
    </aside>
  );
}
