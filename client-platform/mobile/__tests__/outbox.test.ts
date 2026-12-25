// A request written without a connection is kept on the phone and sent when the connection returns.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ApiError } from "@/api";
import { flushOutbox, keepForLater, removePending, setAfterFlush, type Pending } from "@/data";

jest.mock("@/api", () => {
  const actual = jest.requireActual("@/api");
  return { ...actual, post: jest.fn(), upload: jest.fn(), get: jest.fn(), refresh: jest.fn(async () => true), getAccessToken: () => "token" };
});
const api = jest.requireMock("@/api") as { post: jest.Mock; upload: jest.Mock };

const item = (ref: string, files: Pending["files"] = []): Pending => ({ ref, files, created_at: new Date().toISOString(), subject: "The printer shows an error", body: { category: "printer", description: "The printer shows an error.", urgent: false } });
const saved = async () => JSON.parse((await AsyncStorage.getItem("outbox:requests")) ?? "[]") as Pending[];

beforeEach(async () => { for (const p of await saved()) removePending(p.ref); api.post.mockReset(); api.upload.mockReset(); setAfterFlush(() => {}); });

it("keeps the request on the phone", async () => {
  await keepForLater(item("app-1"));
  expect((await saved()).map((p) => p.ref)).toEqual(["app-1"]);
});

it("sends files first, then the request with its reference, and tells the screen", async () => {
  const done = jest.fn();
  setAfterFlush(done);
  api.upload.mockResolvedValue({ id: "file-1" });
  api.post.mockResolvedValue({ id: "ticket-1" });
  await keepForLater(item("app-2", [{ uri: "file:///photo.jpg", name: "photo.jpg", type: "image/jpeg" }]));
  await flushOutbox();
  expect(api.upload).toHaveBeenCalledTimes(1);
  expect(api.post).toHaveBeenCalledWith("/tickets", expect.objectContaining({ client_ref: "app-2", attachment_ids: ["file-1"], category: "printer" }));
  expect(await saved()).toEqual([]);
  expect(done).toHaveBeenCalledWith(1);
});

it("waits when there is still no connection", async () => {
  api.post.mockRejectedValue(new ApiError(0, "offline", "We cannot reach the service right now."));
  await keepForLater(item("app-3"));
  await flushOutbox();
  const left = await saved();
  expect(left.map((p) => p.ref)).toEqual(["app-3"]);
  expect(left[0].error).toBeUndefined();                                 // nothing is wrong with the request itself
});

it("keeps a refused request with the reason, so nothing typed is lost", async () => {
  api.post.mockRejectedValue(new ApiError(422, "invalid_input", "Please describe the problem in a few words."));
  await keepForLater(item("app-4"));
  await flushOutbox();
  expect((await saved())[0]).toMatchObject({ ref: "app-4", error: "Please describe the problem in a few words." });
});
