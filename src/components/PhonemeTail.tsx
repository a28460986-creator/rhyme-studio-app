interface PhonemeTailProps {
  phonemes: string;
  tail: string;
  className?: string;
}

/**
 * Renders an ARPAbet phoneme sequence with its final rhyme tail
 * gently emphasized for quick visual comparison.
 */
export function PhonemeTail({ phonemes, tail, className = '' }: PhonemeTailProps) {
  if (!phonemes) {
    return <span className={`font-mono text-ink-subtle ${className}`}>—</span>;
  }

  const cleanPhones = phonemes.trim();
  const cleanTail = tail.trim();
  const tailIndex = cleanTail ? cleanPhones.lastIndexOf(cleanTail) : -1;

  if (tailIndex < 0) {
    return <span className={`font-mono text-ink-muted ${className}`}>{cleanPhones}</span>;
  }

  const prefix = cleanPhones.slice(0, tailIndex);
  const matched = cleanPhones.slice(tailIndex);

  return (
    <span className={`font-mono break-words ${className}`}>
      {prefix && <span className="text-ink-subtle">{prefix}</span>}
      <span className="font-medium text-accent">{matched}</span>
    </span>
  );
}
