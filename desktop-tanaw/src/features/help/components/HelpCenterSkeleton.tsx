import { Skeleton, SkeletonLine } from "../../../ui-kit/components/Spinner";

const SUGGESTIONS = ["7.5rem", "6rem", "6.5rem", "4.5rem", "7rem"];
const TOPICS = [62, 74, 58, 70, 66, 78, 60, 72, 64];

/**
 * The Help Center home in outline while its code loads: the title with the search beside it on
 * wide pages, then Start here and the topic index, built from the page's own classes so each part
 * keeps its size and place.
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
          <div className="help-main">
            <div className="help-view">
              <div className="help-section">
                <div className="help-section-header">
                  <div className="help-section-title">
                    <SkeletonLine width="7rem" />
                  </div>
                </div>
                <ul className="help-list" data-columns data-brief>
                  {[70, 78, 62, 74].map((width) => (
                    <li key={width}>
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
              </div>
              <div className="help-section">
                <div className="help-section-header">
                  <div className="help-section-title">
                    <SkeletonLine width="9rem" />
                  </div>
                </div>
                <ul className="help-index">
                  {TOPICS.map((width, topic) => (
                    <li key={topic}>
                      <div className="help-index-item">
                        <span className="help-index-name">
                          <SkeletonLine width={`${width - 20}%`} />
                        </span>
                        <span className="help-index-description">
                          <SkeletonLine width={`${width}%`} />
                        </span>
                        <span className="help-index-count">
                          <SkeletonLine width="4.5rem" />
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
