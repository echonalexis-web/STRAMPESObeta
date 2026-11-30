// persistUploads("avatar") re-encodes public profile photos so EXIF (GPS
// included) never reaches storage. Other categories are untouched.

jest.mock("../services/storageService", () => ({
  upload: jest.fn(async (file) => ({ storedValue: "stored:" + file.originalname })),
  remove: jest.fn(),
}));

const sharp = require("sharp");
const storageService = require("../services/storageService");
const { persistUploads } = require("../middleware/upload");

const jpegWithExif = () =>
  sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 200, g: 10, b: 10 } } })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Copyright: "secret-owner", Artist: "gps-home" } } })
    .toBuffer();

const run = async (category, file) => {
  const req = { file, user: { id: "u1" } };
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
  const next = jest.fn();
  await persistUploads(category)(req, res, next);
  return { req, res, next };
};

beforeEach(() => storageService.upload.mockClear());

test("avatar JPEG is re-encoded without EXIF", async () => {
  const buffer = await jpegWithExif();
  expect((await sharp(buffer).metadata()).exif).toBeDefined();

  const { next } = await run("avatar", { buffer, mimetype: "image/jpeg", originalname: "me.jpg", size: buffer.length });
  expect(next).toHaveBeenCalled();
  const uploaded = storageService.upload.mock.calls[0][0];
  const meta = await sharp(uploaded.buffer).metadata();
  expect(meta.format).toBe("jpeg");
  expect(meta.exif).toBeUndefined();
});

test("avatar that sharp cannot decode is refused with 400", async () => {
  const { res, next } = await run("avatar", {
    buffer: Buffer.from("not really a png"),
    mimetype: "image/png",
    originalname: "x.png",
    size: 16,
  });
  expect(next).not.toHaveBeenCalled();
  expect(res.status).toHaveBeenCalledWith(400);
  expect(storageService.upload).not.toHaveBeenCalled();
});

test("non-avatar categories are stored byte-for-byte", async () => {
  const buffer = await jpegWithExif();
  await run("news", { buffer, mimetype: "image/jpeg", originalname: "n.jpg", size: buffer.length });
  expect(storageService.upload.mock.calls[0][0].buffer).toBe(buffer);
});
