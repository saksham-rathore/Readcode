import { useTransientText } from "./useTransientText";
import { useEffect, useState } from "react";
import { workspaceRequest } from "./api";
import AdvancedPullRequestReview from "./AdvancedPullRequestReview";

type PullRequest = { number: number; title: string; state: string; url: string };

export default function WorkspacePullRequests({ projectId, threadId, linked, modelAvailable }: {
  projectId: string;
  threadId: string;
  linked: boolean;
  modelAvailable: boolean;
}) {
  const [items, setItems] = useState<PullRequest[] | null>(null);
  const [linkedNumbers, setLinkedNumbers] = useState<number[]>([]);
  const [error, setError] = useTransientText();
  const [pending, setPending] = useState<number | null>(null);
  const [reviewNumber, setReviewNumber] = useState<number | null>(null);
  const threadPath = threadId ? `threads/${threadId}/pull-requests` : "";
  const path = linked ? threadPath : projectId ? `projects/${projectId}/pull-requests` : "";

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const links = threadPath ? workspaceRequest<PullRequest[]>(threadPath, undefined, signal) : Promise.resolve([]);
    Promise.all([linked ? links : workspaceRequest<PullRequest[]>(path, undefined, signal), links])
      .then(([pulls, currentLinks]) => {
        if (signal.aborted) return;
        setItems(pulls);
        setLinkedNumbers(currentLinks.map(pull => pull.number));
      })
      .catch((error: Error) => { if (!signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [linked, path, threadPath]);

  async function changeLink(number: number, add: boolean) {
    if (!threadPath || pending !== null) return;
    setPending(number);
    setError("");
    try {
      await workspaceRequest(threadPath, { number, linked: add });
      setLinkedNumbers(numbers => add ? [...numbers, number] : numbers.filter(item => item !== number));
      if (linked && !add) setItems(current => current?.filter(item => item.number !== number) ?? null);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setPending(null);
    }
  }

  if (!path) return <p>{linked ? "Select a thread to see its linked pull requests." : "Select a project first."}</p>;
  return (
    <div className="workspace-stack">
      {error && <p className="workspace-alert" role="alert">{error}</p>}
      {items === null && !error && <p role="status">Loading pull requests…</p>}
      {items?.length === 0 && <p>{linked ? "No pull requests are linked to this thread." : "No pull requests found."}</p>}
      {items?.map(item => {
        const isLinked = linkedNumbers.includes(item.number);
        return <article className="workspace-pull" key={item.number}>
          <a href={item.url} target="_blank" rel="noopener noreferrer">#{item.number} {item.title} ↗</a>
          {!linked && <small>{item.state}</small>}
          {threadPath && <button type="button" className="workspace-quiet" aria-expanded={reviewNumber === item.number}
            onClick={() => setReviewNumber(reviewNumber === item.number ? null : item.number)}>
            {reviewNumber === item.number ? "Close review" : "Advanced PR Review"}
          </button>}
          {threadPath && <button type="button" className="workspace-quiet" disabled={pending !== null}
            onClick={() => void changeLink(item.number, !isLinked)}>{isLinked ? "Unlink from thread" : "Link to thread"}</button>}
          {reviewNumber === item.number && <AdvancedPullRequestReview path={`${threadPath}/${item.number}/review`}
            modelAvailable={modelAvailable} github={new URL(item.url).hostname === "github.com"} />}
        </article>;
      })}
    </div>
  );
}
