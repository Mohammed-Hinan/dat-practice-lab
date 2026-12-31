import React from 'react';

interface ParsedPrompt {
  contextLabel?: string;
  contextText?: string;
  stem: string;
}

export function parseQuestionPrompt(raw: string): ParsedPrompt {
  const text = (raw || '').trim();
  if (!text) return { stem: '' };

  // Format A: "[Passage] <passage body>\n\n<question stem>"
  if (text.startsWith('[Passage]')) {
    const rest = text.slice('[Passage]'.length).trim();
    const sepIdx = rest.lastIndexOf('\n\n');
    if (sepIdx > 0) {
      const passage = rest.slice(0, sepIdx).trim();
      const stem = rest.slice(sepIdx + 2).trim();
      if (passage && stem) {
        return { contextLabel: 'Reading Passage', contextText: passage, stem };
      }
    }
    return { contextLabel: 'Reading Passage', contextText: rest, stem: '' };
  }

  // Format B: "<question stem> Directions: Read the passage. Then answer the questions below[.]? <passage body>"
  const dirMatch = text.match(
    /^(.*?)\s+Directions:\s*Read the passage\.\s*Then answer the questions below\.?\s+([\s\S]+)$/i
  );
  if (dirMatch) {
    const stem = dirMatch[1].trim();
    const passage = dirMatch[2].trim();
    if (stem && passage) {
      return { contextLabel: 'Reading Passage', contextText: passage, stem };
    }
  }

  // Format C: "Directions: ... \n\n<question stem>" or "Each of these questions is based on...\n\n<stem>"
  if (
    (text.startsWith('Directions:') ||
      text.startsWith('Each of these questions is based on the information given below:')) &&
    text.includes('\n\n')
  ) {
    const sepIdx = text.lastIndexOf('\n\n');
    const setup = text.slice(0, sepIdx).trim();
    const stem = text.slice(sepIdx + 2).trim();
    if (setup && stem) {
      return { contextLabel: 'Directions & Setup', contextText: setup, stem };
    }
  }

  return { stem: text };
}

export const QuestionPromptText: React.FC<{
  text: string;
  stemClassName?: string;
  compact?: boolean;
}> = ({
  text,
  stemClassName = 'text-[15px] leading-relaxed text-[#111111] whitespace-pre-line',
  compact = false,
}) => {
  const parsed = React.useMemo(() => parseQuestionPrompt(text), [text]);

  if (!parsed.contextText) {
    return <p className={stemClassName}>{parsed.stem}</p>;
  }

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      <div className="rounded-lg border border-[#e3dfd6] bg-[#f8f7f4] px-3.5 py-3 space-y-1.5">
        <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#666666]">
          {parsed.contextLabel || 'Passage'}
        </div>
        <div
          className={`text-[#222222] whitespace-pre-line overflow-y-auto pr-1 ${
            compact
              ? 'text-[12.5px] leading-relaxed max-h-[190px]'
              : 'text-[13.5px] leading-[1.65] max-h-[260px]'
          }`}
        >
          {parsed.contextText}
        </div>
      </div>
      {parsed.stem && <p className={stemClassName}>{parsed.stem}</p>}
    </div>
  );
};
