"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * Shown for a version or campaign that does not exist (a typo, a renamed folder, an old link). It names what was
 * asked for and links to the nearest real place: the campaign of a missing version, then the lists.
 */
export default function NotFound() {
  const pathname = decodeURI(usePathname() ?? "");
  const [, kind, brand, campaign, version] = pathname.split("/");
  const isVersion = kind === "r" && brand && campaign && version;
  const isCampaign = kind === "c" && brand && campaign;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{isVersion ? "Version not found" : isCampaign ? "Campaign not found" : "Page not found"}</h1>
          <p className="lead">
            {isVersion ? (
              <>
                There is no version <span className="mono">{version}</span> in <span className="mono">{brand}/{campaign}</span>. It may have been
                renamed or removed, or the link has a typo.
              </>
            ) : isCampaign ? (
              <>
                There is no campaign <span className="mono">{brand}/{campaign}</span> in this store. It may have been renamed, or the link has a typo.
              </>
            ) : (
              <>
                Nothing lives at <span className="mono">{pathname}</span>.
              </>
            )}
          </p>
        </div>
      </div>
      <div className="inline-form">
        {isVersion && (
          <Link className="btn primary" href={`/c/${brand}/${campaign}`}>
            Open {brand}/{campaign}
          </Link>
        )}
        <Link className={`btn ${isVersion ? "" : "primary"}`} href="/">
          All versions
        </Link>
        <Link className="btn" href="/campaigns">
          Campaigns
        </Link>
      </div>
      {isVersion && <p className="muted small" style={{ marginTop: 12 }}>If the campaign is missing too, that link shows the same kind of page.</p>}
    </>
  );
}
