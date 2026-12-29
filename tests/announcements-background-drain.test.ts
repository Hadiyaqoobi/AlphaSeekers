import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
const mocks=vi.hoisted(()=>({drain:vi.fn(),wake:vi.fn(),register:vi.fn()}));
vi.mock("@/lib/jobs/worker",()=>({drainOnce:mocks.drain}));
vi.mock("@/lib/jobs/handlers",()=>({registerAllHandlers:mocks.register}));
vi.mock("@/lib/platform/announcements",()=>({nextAnnouncementWakeMs:mocks.wake}));
vi.mock("@/lib/observability/logger",()=>({logger:{warn:vi.fn()}}));
const idle={processed:0,announcementProcessed:0,succeeded:0,retried:0,deadLettered:0};
describe("announcement background drain",()=>{
 beforeEach(()=>{vi.resetModules();vi.useFakeTimers();vi.stubEnv("JOBS_BACKGROUND_DRAIN","on");mocks.drain.mockReset();mocks.wake.mockReset();mocks.register.mockReset();});
 afterEach(()=>{vi.clearAllTimers();vi.useRealTimers();vi.unstubAllEnvs();});
 it("continues after announcement-only batches and stops on held quota",async()=>{
  mocks.drain.mockResolvedValueOnce({...idle,announcementProcessed:5}).mockResolvedValueOnce({...idle,announcementProcessed:3}).mockResolvedValue(idle);
  mocks.wake.mockResolvedValue(null);
  const {scheduleBackgroundDrain}=await import("@/lib/jobs/background-drain");
  scheduleBackgroundDrain(0);
  await vi.advanceTimersByTimeAsync(10);
  expect(mocks.drain).toHaveBeenCalledTimes(3);
  expect(mocks.wake).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
 });
 it("bounds a long batch and uses a delayed follow-up",async()=>{
  mocks.drain.mockResolvedValue({...idle,announcementProcessed:5});
  mocks.wake.mockResolvedValueOnce(2000).mockResolvedValue(null);
  const {scheduleBackgroundDrain}=await import("@/lib/jobs/background-drain");
  scheduleBackgroundDrain(0);
  await vi.advanceTimersByTimeAsync(10);
  expect(mocks.drain).toHaveBeenCalledTimes(20);
  expect(vi.getTimerCount()).toBe(1);
  mocks.drain.mockResolvedValue(idle);
  await vi.advanceTimersByTimeAsync(2000);
  expect(mocks.drain).toHaveBeenCalledTimes(21);
  expect(vi.getTimerCount()).toBe(0);
 });
});
