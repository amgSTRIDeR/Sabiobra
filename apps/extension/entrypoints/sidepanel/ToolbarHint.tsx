import { useEffect, useState } from 'react';

/**
 * Whether the extension icon is pinned in Chrome's toolbar; null until Chrome says. Chrome tells of
 * a change only from version 130; earlier, the panel asks again when it is shown.
 */
export function useIconOnToolbar(): boolean | null {
  const [onToolbar, setOnToolbar] = useState<boolean | null>(null);
  useEffect(() => {
    const ask = () => void browser.action.getUserSettings().then((settings) => setOnToolbar(settings.isOnToolbar === true));
    const onChanged = (change: { isOnToolbar?: boolean }) => {
      if (change.isOnToolbar !== undefined) setOnToolbar(change.isOnToolbar);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') ask();
    };
    ask();
    // Older Chrome has no such event: the check on showing the panel covers it.
    browser.action.onUserSettingsChanged?.addListener(onChanged);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      browser.action.onUserSettingsChanged?.removeListener(onChanged);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return onToolbar;
}

/**
 * A piece of Chrome's toolbar, drawn: the pointer moves to the Sabiobra icon and clicks it, or, when
 * the icon is not pinned, opens the extensions menu and clicks Sabiobra there (canvas page
 * "Workspace", "No access"). Under reduced motion the pointer rests where it clicks.
 */
export function ToolbarHint(props: { pinned: boolean }) {
  const { pinned } = props;
  return (
    <div
      className={`toolbar-scene ${pinned ? 'scene-pinned' : 'scene-menu'}`}
      role="img"
      aria-label={
        pinned
          ? "Chrome's toolbar above this panel: the pointer clicks the Sabiobra icon"
          : "Chrome's toolbar above this panel: the pointer opens the extensions menu and clicks Sabiobra"
      }
    >
      <div className="toolbar-strip">
        <div className="toolbar-address">
          sabiobra.com
          <StarIcon />
        </div>
        <span className="toolbar-slot slot-other">
          <OtherIcon />
        </span>
        {pinned ? (
          <>
            <span className="toolbar-slot slot-puzzle">
              <PuzzleIcon />
            </span>
            <span className="toolbar-slot slot-ours">
              <img src="/icon/32.png" alt="" width={20} height={20} />
              <span className="toolbar-ring" />
            </span>
          </>
        ) : (
          <span className="toolbar-slot slot-ours slot-puzzle-menu">
            <PuzzleIcon />
          </span>
        )}
        <span className="toolbar-avatar" />
      </div>
      {!pinned && (
        <div className="toolbar-menu">
          <div className="toolbar-menu-head">Extensions</div>
          <div className="toolbar-menu-row">
            <img src="/icon/32.png" alt="" width={18} height={18} />
            Sabiobra
            <PinIcon />
          </div>
        </div>
      )}
      <svg className="toolbar-cursor" width="18" height="22" viewBox="0 0 18 22" aria-hidden="true">
        <path
          d="M1 1l0 17 4.5-4.2 3 6.7 3-1.4-3-6.5 6.3-.3z"
          fill="#ffffff"
          stroke="#17191c"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/** Chrome's extensions icon, traced from its toolbar. */
function PuzzleIcon() {
  return (
    <svg width="18" height="16" viewBox="8.5 4.5 19 16.5" aria-hidden="true">
      <path
        d="M12 11.2V8H24.2V19.6H13.6M12 11.2L15.4 14.6L11.2 18.6L9.8 17.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16.6 7.6V6.2a.8.8 0 0 1 .8-.8h1.4a.8.8 0 0 1 .8.8v1.4zM24 12.2h1.6a.8.8 0 0 1 .8.8v1.7a.8.8 0 0 1-.8.8H24z"
        fill="currentColor"
      />
    </svg>
  );
}

function OtherIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2" y="2" width="12" height="12" rx="3" fill="currentColor" opacity="0.45" />
    </svg>
  );
}

function StarIcon() {
  return (
    <svg
      className="toolbar-star"
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg
      className="toolbar-pin"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 17v5M9 3h6l-1 6 3 4H7l3-4z" />
    </svg>
  );
}
