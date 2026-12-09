import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import JobMatchWeightsSection from "./JobMatchWeightsSection";
import { jobAPI } from "../services/api";

vi.mock("../services/api", () => ({
  jobAPI: { getMatchWeights: vi.fn(), updateMatchWeights: vi.fn(), resetMatchWeights: vi.fn() },
}));
vi.mock("./MatchWeightsEditor", () => ({
  default: ({ onSave, onReset, resetLabel }) => (
    <div>
      <button type="button" onClick={() => onSave({ skills: 100 })}>save weights</button>
      {onReset ? <button type="button" onClick={onReset}>{resetLabel}</button> : null}
    </div>
  ),
}));

const load = (data) => jobAPI.getMatchWeights.mockResolvedValue({ data });

beforeEach(() => vi.clearAllMocks());

describe("JobMatchWeightsSection", () => {
  it("uses the employer's default weights until custom weights are switched on", async () => {
    load({ weights: null, employerDefault: { skills: 50 }, bounds: {}, isCustom: false });
    render(<JobMatchWeightsSection jobId="j1" />);
    await waitFor(() => expect(screen.getByLabelText(/Use custom matching weights/).disabled).toBe(false));
    expect(jobAPI.getMatchWeights).toHaveBeenCalledWith("j1");
    expect(screen.getByText(/uses your default matching weights/)).toBeTruthy();
    expect(screen.queryByText("save weights")).toBeNull();

    fireEvent.click(screen.getByLabelText(/Use custom matching weights/));
    expect(screen.getByText("save weights")).toBeTruthy();
  });

  it("saves custom weights to the job at once and says so", async () => {
    load({ weights: null, employerDefault: {}, bounds: {}, isCustom: false });
    jobAPI.updateMatchWeights.mockResolvedValue({ data: { weights: { skills: 100 } } });
    const onNotice = vi.fn();
    render(<JobMatchWeightsSection jobId="j1" onNotice={onNotice} />);
    await waitFor(() => expect(screen.getByLabelText(/Use custom matching weights/).disabled).toBe(false));
    fireEvent.click(screen.getByLabelText(/Use custom matching weights/));
    fireEvent.click(screen.getByText("save weights"));
    await waitFor(() => expect(onNotice).toHaveBeenCalledWith("Custom matching weights saved for this job"));
    expect(jobAPI.updateMatchWeights).toHaveBeenCalledWith("j1", { weights: { skills: 100 } });
  });

  it("switching custom weights off removes the saved override", async () => {
    load({ weights: { skills: 70 }, employerDefault: {}, bounds: {}, isCustom: true });
    jobAPI.resetMatchWeights.mockResolvedValue({});
    render(<JobMatchWeightsSection jobId="j1" />);
    await waitFor(() => expect(screen.getByText("save weights")).toBeTruthy());
    fireEvent.click(screen.getByLabelText(/Use custom matching weights/));
    await waitFor(() => expect(jobAPI.resetMatchWeights).toHaveBeenCalledWith("j1"));
    await waitFor(() => expect(screen.getByText(/uses your default matching weights/)).toBeTruthy());
  });

  it("shows the server's message when the weights cannot be loaded", async () => {
    jobAPI.getMatchWeights.mockRejectedValue({ response: { data: { message: "Not your job" } } });
    render(<JobMatchWeightsSection jobId="j1" />);
    expect((await screen.findByRole("alert")).textContent).toBe("Not your job");
  });
});
