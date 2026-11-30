import { Skeleton, SkeletonLine } from "../../../ui-kit/components/Spinner";

const TOPICS = ["58%", "74%", "66%", "80%", "52%", "70%", "84%", "62%", "76%", "60%"];
const SUGGESTIONS = ["7.5rem", "6rem", "6.5rem", "4.5rem", "7rem"];

/** Article rows: a title and a line of summary, split by the list's own hairlines. */
function ArticleRows({ widths }: { widths: number[] }) {
  return (
    <ul className="help-list" data-columns data-brief>
      {widths.map((width, row) => (
        <li key={row}>
          <div className="help-row">
            <span className="help-row-text">
              <span className="help-row-title">
                <SkeletonLine width={`${width - 24}%`} />
              </span>
              <span className="help-row-snippet">
                <SkeletonLine width={`${width}%`} />
              </span>
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * The Help Center home in outline while its code loads: the title with the search beside it on
 * wide pages, then the topics on the left and Start here and Common issues on the right, built
 * from the page's own classes so each part keeps its size and place.
 */
export function HelpCenterSkeleton({ label = "Loading Help Center" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className="help-center tanaw-skeleton-screen pointer-events-none">
      <div aria-hidden="true" className="help-page help-page--home">
        <div className="help-masthead">
          <div className="help-header">
            <div className="help-title help-title--skeleton">
              <SkeletonLine width="14rem" />
            </div>
            <div className="help-lede">
              <SkeletonLine width="24rem" />
            </div>
          </div>
          <div className="help-search">
            <div className="help-search-field">
              <Skeleton className="h-13 w-full rounded-[12px]" />
            </div>
            <div className="help-suggest">
              <SkeletonLine width="3.5rem" />
              <ul>
                {SUGGESTIONS.map((width) => (
                  <li key={width}>
                    <SkeletonLine width={width} />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <div className="help-layout">
          <div className="help-rail help-sidebar">
            <div className="help-sidebar-title">
              <SkeletonLine width="3.5rem" />
            </div>
            <ul className="help-topics">
              {TOPICS.map((width, topic) => (
                <li key={topic}>
                  <div className="help-topic">
                    <span className="help-topic-label">
                      <SkeletonLine width={width} />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div className="help-main">
            <div className="help-view">
              <div className="help-section">
                <div className="help-section-header">
                  <div className="help-section-title">
                    <SkeletonLine width="7rem" />
                  </div>
                </div>
                <ol className="help-start">
                  {[72, 64, 80, 68].map((width) => (
                    <li key={width}>
                      <div className="help-start-item">
                        <span className="help-start-number">
                          <SkeletonLine width="0.75rem" />
                        </span>
                        <span className="help-start-text">
                          <span className="help-start-title">
                            <SkeletonLine width={`${width}%`} />
                          </span>
                          <span className="help-start-summary">
                            <SkeletonLine width="92%" />
                            <SkeletonLine width="70%" />
                          </span>
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
              <div className="help-section">
                <div className="help-section-header">
                  <div className="help-section-title">
                    <SkeletonLine width="9rem" />
                  </div>
                </div>
                <ArticleRows widths={[70, 78, 62, 74]} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
