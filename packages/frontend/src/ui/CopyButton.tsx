import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

/**
 * Copies some text. Inside the Fabric portal the browser can refuse that, and
 * then the text is shown to be copied by hand.
 */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [isBlocked, setBlocked] = useState(false);
  const isCopied = copied === text;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setBlocked(false);
    } catch {
      setBlocked(true);
    }
  };
  return (
    <>
      <button type="button" className="button" onClick={() => void copy()}>
        {isCopied ? <Check size={15} /> : <Copy size={15} />}
        {isCopied ? 'Copied' : label}
      </button>
      {isBlocked && (
        <label className="field copy-by-hand">
          <span>Your browser does not allow copying here. Copy it from this box:</span>
          <textarea readOnly value={text} onFocus={(e) => e.target.select()} />
        </label>
      )}
    </>
  );
}
