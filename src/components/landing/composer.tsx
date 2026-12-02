'use client';

import { useEffect, useState } from 'react';
import { Sparkles, Loader2, Wand2, ChevronDown, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useApp } from '@/store/app-store';
import { api } from '@/lib/client';
import { DocType, LENGTH_RANGES, TYPE_META } from '@/lib/types';
import { TypeIcon } from '@/components/shared/brand';
import { cn } from '@/lib/utils';

const AUDIENCES = ['General', 'Business', 'Investors', 'Students', 'Executives', 'Engineers'];
const TONES = ['Professional', 'Friendly', 'Academic', 'Persuasive', 'Casual', 'Bold'];
const LANGUAGES = ['English', '中文', 'Español', 'Français', 'Deutsch', '日本語', 'Português', '한국어'];

const EXAMPLES: Record<DocType, string[]> = {
  slides: [
    'Q3 business review for a SaaS startup',
    'Intro to renewable energy for high-school students',
    'Startup pitch: an AI note-taking app',
  ],
  doc: [
    'Product launch announcement for a smartwatch',
    'Remote work policy for a distributed team',
    'Meeting notes: website redesign kickoff',
  ],
  sheet: [
    'Marketing budget tracker for a small agency',
    'Personal monthly expense planner',
    'Sales pipeline for a B2B team',
  ],
  pdf: [
    'Market research summary: electric vehicles in Europe',
    'Onboarding guide for new employees',
    'Quarterly investor report for a fintech startup',
  ],
};

const LENGTH_LABEL: Record<DocType, string[]> = {
  slides: ['5', '8', '12', '16'],
  doc: ['600', '1,200', '2,000', '3,000'],
  sheet: ['8', '15', '25', '40'],
  pdf: ['4', '6', '8', '12'],
};

interface CreditsInfo { plan: string; limit: number; used: number; remaining: number; resetsAt: string }

export function Composer() {
  const [type, setType] = useState<DocType>('slides');
  const [prompt, setPrompt] = useState('');
  const [lengthIdx, setLengthIdx] = useState(1);
  const [audience, setAudience] = useState('General');
  const [tone, setTone] = useState('Professional');
  const [language, setLanguage] = useState('English');
  const [extra, setExtra] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [error, setError] = useState('');
  const [credits, setCredits] = useState<CreditsInfo | null>(null);

  // monthly presentation credits (Free plan ledger)
  useEffect(() => {
    api<CreditsInfo>('/api/credits')
      .then(setCredits)
      .catch(() => setCredits(null));
  }, []);

  const startGeneration = useApp(s => s.startGeneration);
  const lengths = LENGTH_RANGES[type];
  const length = lengths[lengthIdx];

  const submit = () => {
    const value = prompt.trim();
    if (value.length < 3) {
      setError('Tell us what to create — at least a few words.');
      return;
    }
    setError('');
    startGeneration({
      type,
      prompt: value,
      audience,
      tone,
      language,
      length,
      extra: extra.trim() || undefined,
    });
  };

  return (
    <section id="create" className="scroll-mt-20" aria-label="Document generator">
      <div className="rounded-2xl border bg-card p-4 shadow-lg shadow-primary/5 sm:p-6">
        <Tabs value={type} onValueChange={v => setType(v as DocType)}>
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
            {(['slides', 'doc', 'sheet', 'pdf'] as DocType[]).map(t => (
              <TabsTrigger
                key={t}
                value={t}
                className="gap-2 py-2.5 data-[state=checked]:text-accent-foreground"
              >
                <TypeIcon type={t} className="size-4" />
                <span className="text-sm font-medium">{TYPE_META[t].label}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="mt-4">
          <Label htmlFor="prompt" className="sr-only">
            What should we create?
          </Label>
          <Textarea
            id="prompt"
            value={prompt}
            onChange={e => { setPrompt(e.target.value); if (error) setError(''); }}
            placeholder={`Describe your ${TYPE_META[type].plural}… ${TYPE_META[type].hint}`}
            className="min-h-[88px] resize-none border-0 bg-secondary/60 p-4 text-[15px] leading-relaxed placeholder:text-muted-foreground/70 focus-visible:ring-2"
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
            }}
          />
        </div>

        {error && <p className="mt-2 text-sm text-destructive">{error}</p>}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Length</span>
          <div className="flex items-center gap-1" role="group" aria-label="Target length">
            {LENGTH_LABEL[type].map((label, i) => (
              <button
                key={label}
                type="button"
                onClick={() => setLengthIdx(i)}
                aria-pressed={lengthIdx === i}
                className={cn(
                  'h-7 rounded-full px-2.5 text-xs font-medium transition-colors',
                  lengthIdx === i
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-secondary text-secondary-foreground hover:bg-accent'
                )}
              >
                {label}
              </button>
            ))}
            <span className="text-xs text-muted-foreground">{TYPE_META[type].lengthLabel}</span>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="audience" className="mb-1.5 text-xs text-muted-foreground">Audience</Label>
            <Select value={audience} onValueChange={setAudience}>
              <SelectTrigger id="audience" className="h-9 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AUDIENCES.map(a => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="tone" className="mb-1.5 text-xs text-muted-foreground">Tone</Label>
            <Select value={tone} onValueChange={setTone}>
              <SelectTrigger id="tone" className="h-9 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TONES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="language" className="mb-1.5 text-xs text-muted-foreground">Language</Label>
            <Select value={language} onValueChange={setLanguage}>
              <SelectTrigger id="language" className="h-9 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANGUAGES.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAdvanced(v => !v)}
          className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          aria-expanded={advanced}
        >
          <ChevronDown className={cn('size-3.5 transition-transform', advanced && 'rotate-180')} />
          Additional instructions
        </button>
        {advanced && (
          <div className="mt-2">
            <Input
              value={extra}
              onChange={e => setExtra(e.target.value)}
              placeholder="e.g. Include a competitor table, mention Q3 numbers, use simple English…"
              className="h-9 text-sm"
              aria-label="Additional instructions"
            />
          </div>
        )}

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-3 text-xs text-muted-foreground">
            <span>
              <kbd className="rounded border bg-muted px-1 py-0.5 font-mono text-[10px]">⌘</kbd>
              <span className="mx-0.5">+</span>
              <kbd className="rounded border bg-muted px-1 py-0.5 font-mono text-[10px]">Enter</kbd>
              <span className="ml-1.5">to generate</span>
            </span>
            {credits && (
              <span
                className="inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-1 font-medium"
                title={`Resets ${new Date(credits.resetsAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`}
              >
                <Zap className="size-3" aria-hidden />
                {credits.remaining} of {credits.limit} left this month
              </span>
            )}
          </p>
          <Button size="lg" className="w-full sm:w-auto" onClick={submit} disabled={credits !== null && credits.remaining <= 0}>
            <Sparkles className="size-4" />
            Generate {TYPE_META[type].label}
          </Button>
        </div>
        {credits !== null && credits.remaining <= 0 && (
          <p className="mt-2 text-sm text-destructive">
            This month's {credits.limit} free presentations are used up — generation resumes {new Date(credits.resetsAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.
          </p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2" aria-label="Example prompts">
        <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
          <Wand2 className="size-3.5" /> Try:
        </span>
        {EXAMPLES[type].map(ex => (
          <button
            key={ex}
            type="button"
            onClick={() => setPrompt(ex)}
            className="rounded-full border bg-background px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
          >
            {ex}
          </button>
        ))}
      </div>
    </section>
  );
}
