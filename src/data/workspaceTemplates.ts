import type { DatabaseStarterBlueprint } from '../types/workspace';
import { DATABASE_STARTER_BLUEPRINTS } from './databaseTemplates';

export type WorkspaceTemplateCategory =
  | 'Full Systems'
  | 'Pages & Wikis'
  | 'Articles & Essays'
  | 'Relational Databases';

export interface WorkspaceTemplateStarter {
  id: string;
  name: string;
  category: Exclude<WorkspaceTemplateCategory, 'Relational Databases'>;
  icon: string;
  coverUrl: string;
  description: string;
  tags: string[];
  pageTitle: string;
  /** Function returning TipTap JSON string; receives paired inline databaseId when present */
  buildContentJson: (inlineDbId?: string) => string;
  /** Optional paired database blueprint created & embedded directly inside the page */
  pairedDatabase?: {
    blueprintId: string;
    name: string;
    sampleRows: { title: string; extras?: Record<string, string | number | boolean | string[]> }[];
  };
}

export const WORKSPACE_STARTER_TEMPLATES: WorkspaceTemplateStarter[] = [
  {
    id: 'sys_weekly_review',
    name: 'Weekly Executive Review System',
    category: 'Full Systems',
    icon: 'calendar',
    coverUrl: 'gradient:marigold',
    description:
      'Complete weekly reflection page paired with an embedded Sprint & Timebox Log database.',
    tags: ['weekly-review', 'planning', 'execution'],
    pageTitle: 'Weekly Executive Review',
    pairedDatabase: {
      blueprintId: 'tpl_daily_planner',
      name: 'Weekly Sprint Log',
      sampleRows: [
        {
          title: 'Deep work architecture block',
          extras: { Done: false, Priority: 'P1 Critical' },
        },
        {
          title: 'Clear inbox & review active goals',
          extras: { Done: true, Priority: 'P2 Important' },
        },
      ],
    },
    buildContentJson: (inlineDbId) =>
      JSON.stringify({
        type: 'doc',
        content: [
          {
            type: 'callout',
            attrs: { tone: 'amber', icon: 'info' },
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: 'Review wins, open loops, and focus priorities below. Use the AI Copilot button anytime to summarize or extract next week’s tasks.',
                  },
                ],
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '1. Top Wins & Key Lessons' }] },
          {
            type: 'bulletList',
            content: [
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Biggest progress milestone achieved this week:' }] }] },
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bottleneck or friction to eliminate next week:' }] }] },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '2. Next Week Commitment Checklist' }] },
          {
            type: 'taskList',
            content: [
              { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Audit overdue tasks and reschedule realistic due dates' }] }] },
              { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Timebox 3 deep work sessions on calendar' }] }] },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '3. Embedded Sprint Timeboxes' }] },
          ...(inlineDbId ? [{ type: 'inlineDatabase', attrs: { databaseId: inlineDbId } }] : []),
        ],
      }),
  },
  {
    id: 'sys_knowledge_hub',
    name: 'Personal Knowledge & Reading Hub',
    category: 'Full Systems',
    icon: 'book',
    coverUrl: 'gradient:cobalt',
    description:
      'Structured synthesis wiki paired with a Reading & Media Library database right inside the page.',
    tags: ['knowledge', 'reading', 'wiki'],
    pageTitle: 'Knowledge Synthesis Hub',
    pairedDatabase: {
      blueprintId: 'tpl_reading_tracker',
      name: 'Reading & Reference Library',
      sampleRows: [
        {
          title: 'Designing Data-Intensive Applications',
          extras: { Author: 'Martin Kleppmann', Status: 'Reading', 'Rating (1-5)': 5 },
        },
        {
          title: 'How to Take Smart Notes',
          extras: { Author: 'Sönke Ahrens', Status: 'Completed', 'Rating (1-5)': 5 },
        },
      ],
    },
    buildContentJson: (inlineDbId) =>
      JSON.stringify({
        type: 'doc',
        content: [
          { type: 'tocBlock' },
          {
            type: 'callout',
            attrs: { tone: 'blue', icon: 'info' },
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: 'Link related pages using [[Page Title]] syntax to build backlinks across your Knowledge Graph.',
                  },
                ],
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Core Evergreen Topics' }] },
          {
            type: 'bulletList',
            content: [
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Systems Architecture & Engineering Notes' }] }] },
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Mental Models & Decision Frameworks' }] }] },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Connected Reading Library' }] },
          ...(inlineDbId ? [{ type: 'inlineDatabase', attrs: { databaseId: inlineDbId } }] : []),
        ],
      }),
  },
  {
    id: 'sys_project_launchpad',
    name: 'Project Launchpad Pack',
    category: 'Full Systems',
    icon: 'rocket',
    coverUrl: 'gradient:emerald',
    description:
      'Technical brief, architecture section, risks callout, and embedded Project Tracker database.',
    tags: ['projects', 'roadmap', 'specs'],
    pageTitle: 'Project Launchpad Brief',
    pairedDatabase: {
      blueprintId: 'tpl_project_tracker',
      name: 'Project Deliverables Tracker',
      sampleRows: [
        {
          title: 'Scope & Architecture Spec',
          extras: { Status: 'In Progress', Priority: 'High', 'Est. Hours': 8 },
        },
        {
          title: 'End-to-End QA & Release Checklist',
          extras: { Status: 'Backlog', Priority: 'High', 'Est. Hours': 6 },
        },
      ],
    },
    buildContentJson: (inlineDbId) =>
      JSON.stringify({
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Problem Statement & Scope' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Outline the target outcome, user value, non-goals, and concrete delivery milestones for this initiative.',
              },
            ],
          },
          {
            type: 'callout',
            attrs: { tone: 'emerald', icon: 'info' },
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Success Criteria: Ship measurable value on schedule with clear verification.' }],
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Deliverables Database' }] },
          ...(inlineDbId ? [{ type: 'inlineDatabase', attrs: { databaseId: inlineDbId } }] : []),
        ],
      }),
  },
  {
    id: 'page_meeting_notes',
    name: 'Meeting Notes & Decision Log',
    category: 'Pages & Wikis',
    icon: 'file',
    coverUrl: 'gradient:plum',
    description:
      'Clean agenda, key decisions callout, discussion bullets, and owner action checklist.',
    tags: ['meetings', 'decisions', 'notes'],
    pageTitle: 'Meeting Notes & Decisions',
    buildContentJson: () =>
      JSON.stringify({
        type: 'doc',
        content: [
          {
            type: 'callout',
            attrs: { tone: 'blue', icon: 'info' },
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Key Decisions Made: Summarize final agreements here immediately after the session.' }],
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Agenda' }] },
          {
            type: 'bulletList',
            content: [
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Status updates & blockers' }] }] },
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Open design or scope questions' }] }] },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Action Items' }] },
          {
            type: 'taskList',
            content: [
              { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Follow up on key deliverables' }] }] },
            ],
          },
        ],
      }),
  },
  {
    id: 'page_study_blueprint',
    name: 'Study & Exam Mastery Plan',
    category: 'Pages & Wikis',
    icon: 'graduation',
    coverUrl: 'gradient:coral',
    description:
      'Structured study syllabus with formula block example, active recall checklist, and core summaries.',
    tags: ['study', 'learning', 'exam-prep'],
    pageTitle: 'Study Mastery Blueprint',
    buildContentJson: () =>
      JSON.stringify({
        type: 'doc',
        content: [
          { type: 'tocBlock' },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Core Concepts & Key Equations' }] },
          { type: 'mathBlock', attrs: { latex: 'R = e^{-t / S}' } },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Active Recall & Spaced Repetition Checklist' }] },
          {
            type: 'taskList',
            content: [
              { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Write concept summary in own words without notes' }] }] },
              { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Complete timed practice problems and log weak areas' }] }] },
            ],
          },
        ],
      }),
  },
  {
    id: 'art_longform_editorial',
    name: 'Long-Form Editorial Article',
    category: 'Articles & Essays',
    icon: 'file',
    coverUrl: 'gradient:marigold',
    description:
      'Publication-ready essay layout with opening hook callout, thesis, themed sections, pull quote, and final editing checklist.',
    tags: ['article', 'editorial', 'writing'],
    pageTitle: 'Long-Form Editorial Article',
    buildContentJson: () =>
      JSON.stringify({
        type: 'doc',
        content: [
          { type: 'tocBlock' },
          {
            type: 'callout',
            attrs: { tone: 'amber', icon: 'info' },
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: 'Opening Hook: Lead with a crisp counter-intuitive observation, vivid moment, or concrete question your reader immediately recognizes.',
                  },
                ],
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Core Thesis & Context' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'State the central argument clearly in two to three sentences. Explain why this idea matters right now and what shifts when the reader adopts it.',
              },
            ],
          },
          {
            type: 'blockquote',
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: 'Pull Quote: Capture the single most memorable sentence of your essay here to anchor visual rhythm.',
                  },
                ],
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Key Arguments & Evidence' }] },
          {
            type: 'bulletList',
            content: [
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Point 1 — Primary insight supported by real data or case study' }] }] },
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Point 2 — Practical framework readers can apply today' }] }] },
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Point 3 — Common pitfall & how to navigate around it' }] }] },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Pre-Publish Editorial Checklist' }] },
          {
            type: 'taskList',
            content: [
              { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Run AI Copilot Proofread & Polish before publishing' }] }] },
              { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Verify citations, examples, and clear takeaway ending' }] }] },
            ],
          },
        ],
      }),
  },
  {
    id: 'art_technical_guide',
    name: 'Technical Deep-Dive Guide',
    category: 'Articles & Essays',
    icon: 'code',
    coverUrl: 'gradient:cobalt',
    description:
      'Engineering & research article structure with problem overview, architecture breakdown, starter code block, equation block, and benchmarks.',
    tags: ['article', 'engineering', 'technical'],
    pageTitle: 'Technical Deep-Dive Guide',
    buildContentJson: () =>
      JSON.stringify({
        type: 'doc',
        content: [
          { type: 'tocBlock' },
          {
            type: 'callout',
            attrs: { tone: 'blue', icon: 'info' },
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: 'TL;DR: Summarize the architectural decision, performance impact, and target audience in two lines.',
                  },
                ],
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '1. Problem & Constraints' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Describe the bottleneck, latency budget, reliability requirement, or system trade-off motivating this design.',
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '2. Implementation Pattern' }] },
          {
            type: 'codeBlock',
            attrs: { language: 'typescript' },
            content: [
              {
                type: 'text',
                text: 'export async function executePipeline<T>(input: T): Promise<T> {\n  // Replace with verified implementation snippet\n  return input;\n}',
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '3. Complexity & Verification Model' }] },
          { type: 'mathBlock', attrs: { latex: 'T(n) = O(n \\log n)' } },
          {
            type: 'taskList',
            content: [
              { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Benchmark cold vs warm latency across realistic payloads' }] }] },
              { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Document failure recovery & rollback steps' }] }] },
            ],
          },
        ],
      }),
  },
  {
    id: 'art_newsletter_issue',
    name: 'Weekly Newsletter & Curated Brief',
    category: 'Articles & Essays',
    icon: 'sparkles',
    coverUrl: 'gradient:emerald',
    description:
      'Clean issue format for weekly dispatches featuring an editorial intro, top 3 curated links/insights, and reader action prompts.',
    tags: ['article', 'newsletter', 'curation'],
    pageTitle: 'Weekly Dispatch & Curated Brief',
    buildContentJson: () =>
      JSON.stringify({
        type: 'doc',
        content: [
          {
            type: 'callout',
            attrs: { tone: 'emerald', icon: 'info' },
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: 'Issue Theme: One crisp idea tying this week’s essays, tools, and lessons together.',
                  },
                ],
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Opening Note' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Share a concise reflection from this week’s work, research, or reading before diving into the curated highlights.',
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Top 3 Insights Worth Keeping' }] },
          {
            type: 'orderedList',
            content: [
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Insight #1 — Key takeaway + why it changes behavior' }] }] },
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Insight #2 — Noteworthy article or research highlight' }] }] },
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Insight #3 — Practical experiment to try this week' }] }] },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'One Question for Readers' }] },
          {
            type: 'blockquote',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'What is the highest-leverage habit or system you refined this month?' }],
              },
            ],
          },
        ],
      }),
  },
];

export function findDatabaseBlueprintById(blueprintId: string): DatabaseStarterBlueprint | undefined {
  return DATABASE_STARTER_BLUEPRINTS.find((bp) => bp.id === blueprintId);
}
