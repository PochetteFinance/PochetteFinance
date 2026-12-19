import { beforeAll, beforeEach, expect, it, jest } from '@jest/globals';

const mockRecognize = jest.fn<(uri: string) => Promise<unknown>>();
const mockClearCache = jest.fn();
const mockPending = jest.fn<() => Promise<unknown>>();
const mockLibrary = jest.fn<(options: import('expo-image-picker').ImagePickerOptions) => Promise<unknown>>();
const mockCamera = jest.fn<() => Promise<unknown>>();
const mockGetPermission = jest.fn<() => Promise<unknown>>();
const mockRequestPermission = jest.fn<() => Promise<unknown>>();

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo', () => ({ requireOptionalNativeModule: () => ({ recognizeReceipt: mockRecognize }) }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///pochette/cache/' },
  Directory: class {
    exists = true;
    delete = mockClearCache;
  },
}));
jest.mock('expo-image-picker', () => ({
  getPendingResultAsync: mockPending,
  launchImageLibraryAsync: mockLibrary,
  launchCameraAsync: mockCamera,
  getCameraPermissionsAsync: mockGetPermission,
  requestCameraPermissionsAsync: mockRequestPermission,
}));

import { clearInterruptedReceiptScan, scanReceiptImage } from '@/receipt/native';

const localPhoto = {
  canceled: false,
  assets: [{ uri: 'file:///pochette/cache/ImagePicker/receipt.jpg', width: 1000, height: 1200 }],
};

beforeAll(async () => {
  mockPending.mockResolvedValue(localPhoto);
  await clearInterruptedReceiptScan();
  expect(mockPending).toHaveBeenCalledTimes(1);
  expect(mockClearCache).toHaveBeenCalledTimes(1);
  expect(mockRecognize).not.toHaveBeenCalled();
});

beforeEach(() => {
  jest.clearAllMocks();
  mockRecognize.mockResolvedValue({ lines: ['Grand Total USD 10.99'] });
  mockLibrary.mockResolvedValue(localPhoto);
});

it('opens the library without a permission prompt and clears the scan copy', async () => {
  await expect(scanReceiptImage('library')).resolves.toEqual({ status: 'read', lines: ['Grand Total USD 10.99'] });
  expect(mockLibrary).toHaveBeenCalledWith(expect.objectContaining({
    allowsMultipleSelection: false, selectionLimit: 1,
  }));
  expect(mockGetPermission).not.toHaveBeenCalled();
  expect(mockRecognize).toHaveBeenCalledWith(localPhoto.assets[0].uri);
  expect(mockClearCache).toHaveBeenCalledTimes(1);
});

it('clears image data after cancellation or an OCR error', async () => {
  mockLibrary.mockResolvedValueOnce({ canceled: true, assets: null });
  await expect(scanReceiptImage('library')).resolves.toEqual({ status: 'canceled' });
  expect(mockRecognize).not.toHaveBeenCalled();
  expect(mockClearCache).toHaveBeenCalledTimes(1);

  mockRecognize.mockRejectedValueOnce(new Error('OCR failed'));
  await expect(scanReceiptImage('library')).rejects.toThrow();
  expect(mockClearCache).toHaveBeenCalledTimes(2);
});

it('only requests camera permission on the camera path and handles denial', async () => {
  mockGetPermission.mockResolvedValueOnce({ granted: false, canAskAgain: true });
  mockRequestPermission.mockResolvedValueOnce({ granted: false, canAskAgain: false });
  await expect(scanReceiptImage('camera')).resolves.toEqual({ status: 'permission', canAskAgain: false });
  expect(mockRequestPermission).toHaveBeenCalledTimes(1);
  expect(mockCamera).not.toHaveBeenCalled();
});

it('rejects multiple photos returned unexpectedly by the picker', async () => {
  mockLibrary.mockResolvedValueOnce({
    ...localPhoto,
    assets: [...localPhoto.assets, { ...localPhoto.assets[0], uri: 'file:///second.jpg' }],
  });
  await expect(scanReceiptImage('library')).resolves.toEqual({ status: 'too-many' });
  expect(mockLibrary).toHaveBeenCalledWith(expect.objectContaining({
    allowsMultipleSelection: false, selectionLimit: 1,
  }));
  expect(mockRecognize).not.toHaveBeenCalled();
  expect(mockClearCache).toHaveBeenCalledTimes(1);
});

it('reconstructs a total split into two native OCR columns', async () => {
  mockRecognize.mockResolvedValueOnce({ lines: ['Total', '11.99', '$24.90'], positionedLines: [
    { text: 'Total', left: 10, top: 40, right: 50, bottom: 50 },
    { text: '11.99', left: 70, top: 10, right: 100, bottom: 20 },
    { text: '$24.90', left: 70, top: 41, right: 110, bottom: 51 },
  ] });
  await expect(scanReceiptImage('library')).resolves.toEqual({ status: 'read', lines: ['11.99', 'Total $24.90'] });
});

it('recognizes a camera photo after permission is granted', async () => {
  mockGetPermission.mockResolvedValueOnce({ granted: true, canAskAgain: true });
  mockCamera.mockResolvedValueOnce(localPhoto);
  await expect(scanReceiptImage('camera')).resolves.toEqual({ status: 'read', lines: ['Grand Total USD 10.99'] });
  expect(mockRequestPermission).not.toHaveBeenCalled();
  expect(mockLibrary).not.toHaveBeenCalled();
  expect(mockClearCache).toHaveBeenCalledTimes(1);
});

it('returns empty for unreadable or malformed OCR results', async () => {
  mockRecognize.mockResolvedValueOnce({ lines: [null, ' ', { text: 'garbage' }] });
  await expect(scanReceiptImage('library')).resolves.toEqual({ status: 'empty' });
  expect(mockClearCache).toHaveBeenCalledTimes(1);
});

it('shows processing only after a photo is selected, not while the picker is open', async () => {
  const onProcessing = jest.fn();
  mockLibrary.mockResolvedValueOnce({ canceled: true, assets: null });
  await scanReceiptImage('library', onProcessing);
  expect(onProcessing).not.toHaveBeenCalled();
  await scanReceiptImage('library', onProcessing);
  expect(onProcessing).toHaveBeenCalledTimes(1);
  expect(onProcessing.mock.invocationCallOrder[0]).toBeLessThan(mockRecognize.mock.invocationCallOrder[0]);
});

it('clears the cache if the picker itself fails', async () => {
  mockLibrary.mockRejectedValueOnce(new Error('Picker unavailable'));
  await expect(scanReceiptImage('library')).rejects.toThrow('Picker unavailable');
  expect(mockClearCache).toHaveBeenCalledTimes(1);
});

it('blocks a second scan while the first is open and permits retry afterward', async () => {
  let finish!: (value: unknown) => void;
  const pickerResult = new Promise(resolve => { finish = resolve; });
  mockLibrary.mockReturnValueOnce(pickerResult);
  const first = scanReceiptImage('library');
  await expect(scanReceiptImage('library')).resolves.toEqual({ status: 'canceled' });
  finish({ canceled: true, assets: null });
  await expect(first).resolves.toEqual({ status: 'canceled' });
  await expect(scanReceiptImage('library')).resolves.toEqual({ status: 'read', lines: ['Grand Total USD 10.99'] });
});

it('rejects an oversized selection without reading or dropping any photos', async () => {
  mockLibrary.mockResolvedValueOnce({ ...localPhoto, assets: Array(9).fill(localPhoto.assets[0]) });
  await expect(scanReceiptImage('library')).resolves.toEqual({ status: 'too-many' });
  expect(mockRecognize).not.toHaveBeenCalled();
  expect(mockClearCache).toHaveBeenCalledTimes(1);
});
