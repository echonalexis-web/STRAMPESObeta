import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { governmentIdAPI } from "../../services/api";
import StateBlock from "../../components/StateBlock";
import Pagination from "../../components/Pagination";
import IdReviewList from "../../components/IdReviewList";
import AdminHeader from "./AdminHeader";
import { PAGE_SIZE, TABS, apiPageFor, clampListPage, paramsForTab, parseTab, sliceForPage, tabByKey } from "../../utils/idReviewList";
import { parsePage } from "../../utils/pagination";
import "../../styles/admin.css";
import "../../styles/id-review.css";

const NO_DATA = { items: [], total: 0 };

/** Admin: government IDs waiting for review (pending first), as a compact accordion list with pagination. */
export default function IdReview() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseTab(searchParams.get("tab"));
  const page = parsePage(searchParams.get("page"));
  const { status, empty } = tabByKey(tab);
  const apiPage = apiPageFor(page);
  const [retry, setRetry] = useState(0);
  const listRef = useRef(null);

  // The result is stored with the request it answers, so "loading" is simply "no answer yet".
  const requestKey = `${status}|${apiPage}|${retry}`;
  const [result, setResult] = useState({ key: null, data: NO_DATA, error: "" });

  useEffect(() => {
    let alive = true;
    governmentIdAPI
      .adminList({ status, page: apiPage })
      .then(({ data: body }) => {
        if (alive) setResult({ key: requestKey, data: { items: body?.items || [], total: body?.total || 0 }, error: "" });
      })
      .catch((err) => {
        if (alive) setResult({ key: requestKey, data: NO_DATA, error: err?.response?.data?.message || "Could not load the ID review list." });
      });
    return () => { alive = false; };
  }, [status, apiPage, requestKey]);

  const loading = result.key !== requestKey;
  const { data, error } = result;
  const load = useCallback(() => setRetry((n) => n + 1), []);

  // An out-of-range page (typed in the URL, or the list shrank) goes to the last valid page.
  const lastPage = clampListPage(page, data.total);
  useEffect(() => {
    if (loading || error || lastPage === page) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (lastPage === 1) next.delete("page");
      else next.set("page", String(lastPage));
      return next;
    }, { replace: true });
  }, [loading, error, lastPage, page, setSearchParams]);

  const pageItems = useMemo(() => sliceForPage(data.items, page), [data.items, page]);

  const replaceItem = (updated) =>
    setResult((prev) => ({ ...prev, data: { ...prev.data, items: prev.data.items.map((item) => (item.userId === updated.userId ? { ...item, ...updated } : item)) } }));

  const goToPage = (next) =>
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (next <= 1) params.delete("page");
      else params.set("page", String(next));
      return params;
    });

  return (
    <div className="admin-page idr-page">
      <AdminHeader title="ID Review" description="Check applicants' government IDs and approve or reject them. Only your decision marks an ID verified." />
      <div className="idr-filters" role="tablist" aria-label="Filter by status">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={`idr-filter ${tab === item.key ? "is-active" : ""}`}
            onClick={() => setSearchParams(paramsForTab(searchParams, item.key))}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section className="idr-card" ref={listRef} aria-label="IDs to review">
        {loading ? (
          <StateBlock kind="loading" title="Loading IDs…" />
        ) : error ? (
          <StateBlock kind="error" title={error} onRetry={load} />
        ) : pageItems.length === 0 ? (
          <p className="idr-empty">{empty}</p>
        ) : (
          <IdReviewList items={pageItems} onReviewed={replaceItem} resetKey={`${tab}|${page}`} />
        )}
      </section>

      <Pagination
        variant="card"
        total={error ? 0 : data.total}
        page={page}
        pageSize={PAGE_SIZE}
        showPageSize={false}
        label="IDs"
        disabled={loading}
        idPrefix="idr-pager"
        scrollTargetRef={listRef}
        onPageChange={goToPage}
      />
    </div>
  );
}
