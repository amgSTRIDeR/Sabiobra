import type { CvDocument, DocumentStyle } from '@sabiobra/contracts';

/** A synthetic CV: no real person (PROJECT.md §14.4). */
export const SAMPLE_CV: CvDocument = {
  version: 1,
  header: {
    name: 'Jordan Rivera',
    lines: [
      [{ text: 'Backend Engineer (Go, PostgreSQL)', bold: true }],
      [{ text: 'Lisbon, Portugal (UTC+0) · Remote · Authorized to work in the EU' }],
      [
        { text: 'jordan.rivera@example.com', link: 'mailto:jordan.rivera@example.com' },
        { text: ' · +351 000 000 000 · ' },
        { text: 'github.com/jrivera-example', link: 'https://github.com/jrivera-example' },
      ],
    ],
  },
  sections: [
    {
      heading: 'SUMMARY',
      blocks: [
        {
          kind: 'paragraph',
          runs: [
            {
              text:
                'Backend engineer with 5+ years of experience building payment and billing services in Go and PostgreSQL. ' +
                'Designed idempotent APIs, event-driven reconciliation and observability for a platform processing several million ' +
                'transactions a month.',
            },
          ],
        },
      ],
    },
    {
      heading: 'TECHNICAL SKILLS',
      blocks: [
        { kind: 'paragraph', runs: [{ text: 'Languages:', bold: true }, { text: ' Go, Python, SQL, TypeScript' }] },
        {
          kind: 'paragraph',
          runs: [
            { text: 'Infrastructure:', bold: true },
            {
              text: ' PostgreSQL, Kafka, Redis, Docker, Kubernetes, Terraform, AWS, GitHub Actions, OpenTelemetry, Prometheus, Grafana, gRPC',
            },
          ],
        },
      ],
    },
    {
      heading: 'PROFESSIONAL EXPERIENCE',
      blocks: [
        {
          kind: 'entry',
          title: [{ text: 'Software Engineer | Example Payments', bold: true }],
          dates: [{ text: 'Jan 2021 - Present', bold: true }],
        },
        {
          kind: 'bullet',
          runs: [
            { text: 'Built ' },
            { text: 'Ledgerline', link: 'https://github.com/jrivera-example/ledgerline' },
            {
              text: ', a double-entry ledger service in Go with PostgreSQL, serving all card and bank transfer flows of the platform.',
            },
          ],
        },
        { kind: 'bullet', runs: [{ text: 'Cut p99 latency of the payment API by 35% by removing N+1 queries.' }] },
        {
          kind: 'entry',
          title: [{ text: 'Junior Developer | Example Studio', bold: true }],
          dates: [{ text: 'Mar 2019 - Dec 2020', bold: true }],
        },
        { kind: 'bullet', runs: [{ text: 'Maintained Django services and wrote integration tests with pytest.' }] },
      ],
    },
    {
      heading: 'CERTIFICATIONS',
      blocks: [
        {
          kind: 'paragraph',
          runs: [{ text: '• ' }, { text: 'Example Cloud Developer (2024)', link: 'https://example.com/cert' }],
        },
        { kind: 'paragraph', runs: [{ text: '• Example Database Specialist (2023)' }] },
      ],
    },
    {
      heading: 'LANGUAGES',
      blocks: [{ kind: 'paragraph', runs: [{ text: 'English - C1 | Portuguese - Native' }] }],
    },
  ],
};

/** Close to the user's own CV design: Letter page, centred header, ruled headings. */
export const SAMPLE_STYLE: DocumentStyle = {
  version: 1,
  page: { width: 612, height: 792 },
  margins: { top: 44, right: 36, bottom: 36, left: 36 },
  colors: { text: '#111111', link: '#1a56a6', rule: '#555555' },
  name: { size: 21, align: 'center' },
  headerLines: {
    align: 'center',
    lines: [
      { size: 11, gap: 16.5 },
      { size: 9.6, gap: 13.5 },
      { size: 9.6, gap: 12 },
    ],
  },
  afterHeader: 16.5,
  heading: { size: 10.6, gapBefore: 17, gapAfter: 15, rule: { offset: 3, thickness: 0.75 } },
  body: { size: 9.8, lineGap: 12 },
  blockGap: 12,
  entryGap: 13,
  bullet: { markerOffset: 6, markerRadius: 1.2, textOffset: 14 },
  link: { underline: true },
};
