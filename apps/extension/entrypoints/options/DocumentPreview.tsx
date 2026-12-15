import type { CvBlock, CvDocument, TextRun } from '@sabiobra/contracts';

function Runs(props: { runs: TextRun[] }) {
  return (
    <>
      {props.runs.map((run, index) => {
        const text = run.bold ? <strong>{run.text}</strong> : run.text;
        // Links are shown as text: the preview is for checking what was read, not for opening it.
        return <span key={index} title={run.link}>{run.link ? <u>{text}</u> : text}</span>;
      })}
    </>
  );
}

function Block(props: { block: CvBlock }) {
  const { block } = props;
  if (block.kind === 'entry') {
    return (
      <p>
        {block.dates.length > 0 && (
          <span className="dates">
            <Runs runs={block.dates} />
          </span>
        )}
        <Runs runs={block.title} />
      </p>
    );
  }
  return block.kind === 'bullet' ? (
    <p>
      • <Runs runs={block.runs} />
    </p>
  ) : (
    <p>
      <Runs runs={block.runs} />
    </p>
  );
}

/** The document as it was read from the PDF: the content the app will adapt. */
export function DocumentPreview(props: { document: CvDocument }) {
  const { header, sections } = props.document;
  return (
    <div className="cv-preview">
      <p>
        <strong>{header.name}</strong>
      </p>
      {header.lines.map((line, index) => (
        <p key={index}>
          <Runs runs={line} />
        </p>
      ))}
      {sections.map((section, index) => (
        <section key={index}>
          <h4>{section.heading}</h4>
          {section.blocks.map((block, blockIndex) => (
            <Block key={blockIndex} block={block} />
          ))}
        </section>
      ))}
    </div>
  );
}
