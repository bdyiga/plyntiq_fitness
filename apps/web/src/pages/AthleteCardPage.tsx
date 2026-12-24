import type { CameraFramesDto } from "@plyntiq/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { FlipCard } from "../components/AthleteCard";
import { Button, ButtonLink, Card, EmptyState, FormError, PageHeader, SecondaryButton, ShowMore, Skeleton } from "../components/ui";
import { api, queryKeys } from "../lib/api";
import { bestCameraSprint, cardSubtitle, drawCardImage, type AthleteCardData } from "../lib/athlete-card";
import { buildReadiness, readinessTarget, useSportTests } from "../lib/readiness";
import { useMe } from "../lib/use-me";
import { useTrainingData } from "../lib/use-training-data";

/**
 * The athlete's own view of their card, with a way to share it: a read-only
 * link that shows the card and the frames behind each camera time, and a
 * picture of the card to post or send.
 */
export function AthleteCardPage() {
  const { data: me } = useMe();
  const profile = me?.profile ?? null;
  const { data, isPending } = useTrainingData();
  const sportTests = useSportTests(profile?.primarySportId);
  const queryClient = useQueryClient();
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const card = useMemo<AthleteCardData | null>(() => {
    if (!me || !profile || !data) return null;
    const readiness = sportTests.data ? buildReadiness(profile, data.assessments, sportTests.data, data.today) : null;
    return {
      name: me.user.name,
      subtitle: cardSubtitle(profile),
      sprint: bestCameraSprint(data.assessments),
      readiness: readiness?.score != null ? { score: readiness.score, line: readinessTarget(profile).line } : null,
    };
  }, [me, profile, data, sportTests.data]);

  // The result behind the time on the card, for the frames on its back.
  const best = card?.sprint ? data?.assessments.find((a) => a.definitionId === "sprint_20m" && a.camera && a.value === card.sprint!.value && a.assessedOn === card.sprint!.assessedOn) : undefined;
  const frames = useQuery({ queryKey: [...queryKeys.assessment(best?.id ?? ""), "camera"], queryFn: () => api.cameraFrames(best!.id), enabled: !!best });
  const proof = best && frames.data ? { assessedOn: best.assessedOn, value: best.value, ...pickFrames(frames.data) } : null;

  const share = useMutation({
    mutationFn: () => api.createShareLink({ label: "Athlete card", scopes: ["assessments", "camera_proof", "profile"], expiresInDays: 180 }),
    onSuccess: async (created) => {
      setLink(`${window.location.origin}${created.path}`);
      await queryClient.invalidateQueries({ queryKey: queryKeys.shareLinks });
    },
    onError: (err) => setError(err.message),
  });

  async function sendLink() {
    if (!link) return;
    try {
      if (navigator.share) await navigator.share({ title: `${card?.name ?? "Athlete"} on Plyntiq`, url: link });
      else {
        await navigator.clipboard.writeText(link);
        setNote("Link copied.");
      }
    } catch {
      // Closing the share sheet isn't an error.
    }
  }

  async function saveImage() {
    if (!card) return;
    try {
      const blob = await drawCardImage(card);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "plyntiq-athlete-card.png";
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't make the picture");
    }
  }

  if (!profile) return null;
  return (
    <div className="space-y-6">
      <PageHeader title="Athlete card" />
      {isPending || !card ? (
        <Skeleton className="h-96" />
      ) : (
        <>
          <div className="mx-auto max-w-md">
            <FlipCard card={card} proof={proof} loading={frames.isPending} failed={frames.isError} />
          </div>
          {!card.sprint && (
            <EmptyState title="Add a camera-timed sprint">
              The card leads with your fastest camera-timed 20 m sprint.{" "}
              <ButtonLink to="/assessments/camera" size="sm" variant="secondary">Time a sprint</ButtonLink>
            </EmptyState>
          )}
          <Card>
            <h2 className="font-bold">Share it</h2>
            <FormError message={error} />
            {link ? (
              <div role="status" className="mt-3 space-y-2 rounded-lg bg-highlight p-3 text-sm">
                <p className="font-medium">Your card link is ready. Copy it now: for your security it won't be shown again.</p>
                <input readOnly value={link} aria-label="Card link" className="w-full rounded border border-line bg-surface px-2 py-1" onFocus={(e) => e.currentTarget.select()} />
                <SecondaryButton onClick={sendLink}>Send or copy link</SecondaryButton>
                {note && <p>{note}</p>}
              </div>
            ) : (
              <div className="mt-4 sm:max-w-xs">
                <Button onClick={() => share.mutate()} disabled={share.isPending} arrow>
                  {share.isPending ? "Making link…" : "Make a card link"}
                </Button>
              </div>
            )}
            <SecondaryButton className="mt-3 w-full sm:w-auto" onClick={saveImage}>
              Save as picture
            </SecondaryButton>
            <ShowMore>
              <p>A read-only link with this card, your results and the frames behind each camera time. Notes stay private. Turn it off any time in Settings.</p>
              <p>Verified means the time comes with the two video frames it was read from, so a coach can check it.</p>
            </ShowMore>
          </Card>
        </>
      )}
    </div>
  );
}

const pickFrames = ({ fps, slowMotion, precisionS, startS, finishS, startFrame, finishFrame }: CameraFramesDto) => ({ fps, slowMotion, precisionS, startS, finishS, startFrame, finishFrame });
