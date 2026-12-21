import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { answerQuestion, matchIntent, SUGGESTED_QUESTIONS } from "../src/lib/coach";
import { parseCsv, previewAssessments, previewConditioning, previewWorkouts } from "../src/lib/csv-import";
import { SAMPLE_ATHLETE } from "../src/lib/sample-athlete";
import { ME, mockApi } from "./mock-api";
import { renderRoute } from "./render";

afterEach(() => vi.restoreAllMocks());

describe("CSV import", () => {
  it("parses quotes, escaped quotes, CRLF and a BOM, and skips blank lines", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n\r\n1,2')).toEqual([["a", "b"], ["x, y", 'say "hi"'], ["1", "2"]]);
  });

  it("rejects a file whose columns don't match the template", () => {
    expect(previewAssessments("date,test,value\n2026-10-01,sprint_20m,3.2", []).fileError).toMatch(/Columns don't match/);
  });

  it("validates each assessment row with the app's rules and flags duplicates", () => {
    const csv = [
      "date,test,value,unit,method,surface,footwear,notes",
      "2026-10-01,sprint_20m,3.2,s,timing_gates,grass,boots,",
      "2026-10-01,sprint_20m,32,s,timing_gates,,,",
      "2026-10-08,vertical_jump,55,cm,hand_timed,,,",
      "2026-10-01,sprint_20m,3.2,s,timing_gates,,,",
    ].join("\n");
    const p = previewAssessments(csv, []);
    expect(p.rows.map((r) => [r.input !== null, r.duplicate])).toEqual([[true, false], [false, false], [false, false], [true, true]]);
    expect(p.rows[1]!.errors.join()).toMatch(/Expected 2–10 s/);
    expect(p.rows[2]!.errors.join()).toMatch(/Not a Vertical jump method/);
  });

  it("converts conditioning minutes to seconds and pairs distance with its unit", () => {
    const p = previewConditioning("date,type,duration_min,distance,distance_unit,session_rpe,notes\n2026-10-07,intervals,25,4.2,km,7,\n2026-10-08,run,30,5,,5,", []);
    expect(p.rows[0]!.input).toMatchObject({ durationS: 1500, distanceValue: 4.2, distanceUnit: "km", sessionRpe: 7 });
    expect(p.rows[1]!.input).toBeNull();
  });

  it("groups workout sets by date and names unknown exercises", () => {
    const csv = "date,exercise,reps,load,unit,rpe\n2026-10-06,Back squat,5,100,kg,8\n2026-10-06,back_squat,5,100,kg,\n2026-10-07,Moon press,5,50,kg,";
    const p = previewWorkouts(csv, [], []);
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]!.input?.sets).toHaveLength(2);
    expect(p.rows[0]!.lines).toEqual([2, 3]);
    expect(p.rows[1]!.errors).toEqual(['Line 4: unknown exercise "Moon press"']);
  });
});

describe("Coach answers", () => {
  it("routes each suggested question to a calculated answer", () => {
    expect(SUGGESTED_QUESTIONS.map(matchIntent)).toEqual(["strength", "sprint", "translation", "records", "conditioning", "next"]);
  });

  it("answers from the logs with the numbers behind it", () => {
    const a = answerQuestion("Have my sprint times improved?", SAMPLE_ATHLETE, "acceleration");
    expect(a.answer).toMatch(/^Yes, they've got faster\./);
    expect(a.answer).toMatch(/3\.\d\d → 3\.\d\d s/);
    expect(a.chart?.points.length).toBeGreaterThan(1);
    expect(a.limitations.join()).toMatch(/measured in different ways/);
  });

  it("never claims cause when comparing training and performance", () => {
    const a = answerQuestion("Is my gym training translating into better performance?", SAMPLE_ATHLETE, "acceleration");
    expect(a.answer).not.toMatch(/because|caused|thanks to/i);
    expect(a.limitations[0]).toMatch(/doesn't show that one caused the other/);
  });

  it("won't give a verdict from only two points", () => {
    const twoTests = { ...SAMPLE_ATHLETE, assessments: SAMPLE_ATHLETE.assessments.filter((x) => x.definitionId === "sprint_20m").slice(-2) };
    const a = answerQuestion("Have my sprint times improved?", twoTests, "acceleration");
    expect(a.answer).toMatch(/^Too early to say for sure\./);
    expect(a.interpretation).toMatch(/direction, not a trend/);
  });

  it("says what it can't answer instead of guessing", () => {
    const a = answerQuestion("Will I get injured this season?", SAMPLE_ATHLETE, "acceleration");
    expect(a.answer).toMatch(/I can only answer questions I can calculate/);
    expect(a.measurements).toEqual([]);
  });
});

const EMPTY = { items: [], nextCursor: null };

describe("Coach and import screens", () => {
  it("answers a suggested question on the Coach screen", async () => {
    mockApi({
      "GET /api/me": ME,
      "GET /api/exercises": { exercises: [] },
      "GET /api/workouts": EMPTY,
      "GET /api/conditioning": EMPTY,
      "GET /api/assessments": EMPTY,
    });
    renderRoute("/coach");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Have my sprint times improved?" }));
    const convo = screen.getByRole("region", { name: "Conversation" });
    expect(within(convo).getByText(/You haven't logged any 20 m sprint time data yet/)).toBeInTheDocument();
  });

  it("previews a CSV and saves only the rows confirmed", async () => {
    const api = mockApi({
      "GET /api/me": ME,
      "GET /api/exercises": { exercises: [] },
      "GET /api/workouts": EMPTY,
      "GET /api/conditioning": EMPTY,
      "GET /api/assessments": EMPTY,
      "POST /api/assessments": (req: { body: unknown }) => ({ result: req.body }),
    });
    renderRoute("/import");
    const user = userEvent.setup();
    const csv = "date,test,value,unit,method,surface,footwear,notes\n2026-10-01,sprint_20m,3.2,s,timing_gates,,,\n2026-10-08,sprint_20m,99,s,timing_gates,,,\n";
    const input = await screen.findByLabelText(/CSV file/);
    await waitFor(() => expect(input).toBeEnabled());
    await user.upload(input, new File([csv], "tests.csv", { type: "text/csv" }));
    expect(await screen.findByText(/2 records, 1 with problems/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Import 1 record" }));
    expect(await screen.findByText(/Saved 1, skipped 1/)).toBeInTheDocument();
    expect(api.sent("POST", "/api/assessments")).toHaveLength(1);
    expect(api.sent("POST", "/api/assessments")[0]!.body).toMatchObject({ assessedOn: "2026-10-01", value: 3.2 });
  });
});
