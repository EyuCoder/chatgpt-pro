import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from './ui';

export function CopyButton({ text, label }: { text: () => string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <IconButton
      label={copied ? 'Copied' : label}
      onClick={async () => {
        await navigator.clipboard.writeText(text());
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}>
      {copied ? <Check size={15} /> : <Copy size={15} />}
    </IconButton>
  );
}
