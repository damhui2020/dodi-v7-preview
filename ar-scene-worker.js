/* One vision task per worker gives each WASM runtime an independent context. */
let task;
let taskType;
let precision;
const isDetector = type => ['detector', 'detector-detail', 'object-localizer'].includes(type);
const image = new OffscreenCanvas(320, 320);
const context = image.getContext('2d');

async function loadTask(type, labels) {
  const cdn = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
  const models = 'https://storage.googleapis.com/mediapipe-models';
  const { FilesetResolver, ObjectDetector, ImageClassifier, ImageSegmenter } = await import(cdn + '/vision_bundle.mjs');
  const wasm = await FilesetResolver.forVisionTasks(cdn + '/wasm');
  if (isDetector(type)) {
    const localizing = type === 'object-localizer';
    const createDetector = modelAssetPath => ObjectDetector.createFromOptions(wasm, {
      canvas: new OffscreenCanvas(2, 2),
      baseOptions: {
        delegate: 'CPU',
        modelAssetPath
      },
      runningMode: 'VIDEO', maxResults: localizing ? 6 : 12, scoreThreshold: localizing ? 0.50 : 0.33
    });
    const path = models + '/object_detector/';
    if (localizing) return createDetector(labels);
    if (type === 'detector-detail') {
      precision = 'int8';
      return createDetector(path + 'efficientdet_lite2/int8/1/efficientdet_lite2.tflite');
    }
    precision = 'float32';
    try {
      return await createDetector(path + 'efficientdet_lite0/float32/1/efficientdet_lite0.tflite');
    } catch {
      precision = 'int8';
      return createDetector(path + 'efficientdet_lite0/int8/1/efficientdet_lite0.tflite');
    }
  }
  const classify = type === 'flower';
  const model = classify ? '/image_classifier/efficientnet_lite0/float32/1/efficientnet_lite0.tflite' :
    '/image_segmenter/deeplab_v3/float32/1/deeplab_v3.tflite';
  return (classify ? ImageClassifier : ImageSegmenter).createFromOptions(wasm, {
    canvas: new OffscreenCanvas(2, 2),
    baseOptions: { delegate: 'CPU', modelAssetPath: models + model },
    ...(classify ? { maxResults: 1, scoreThreshold: 0.7 } : {
      outputCategoryMask: true, outputConfidenceMasks: false
    })
  });
}

self.onmessage = async ({ data }) => {
  try {
    taskType ??= data.type;
    task ??= await loadTask(taskType, data.label);
    if (data.warm) {
      if (isDetector(taskType)) task.detectForVideo(image, 0);
      self.postMessage({ ready: true, precision });
      return;
    }
    if (image.width !== data.image.width || image.height !== data.image.height) {
      image.width = data.image.width;
      image.height = data.image.height;
    }
    context.putImageData(data.image, 0, 0);
    if (isDetector(taskType)) {
      const started = performance.now();
      const detections = task.detectForVideo(image, data.timestamp).detections;
      self.postMessage({ detections, inferenceMs: performance.now() - started, precision });
    } else if (taskType === 'flower') {
      const category = task.classify(image).classifications[0]?.categories[0] || null;
      self.postMessage({ category });
    } else {
      const label = task.getLabels().findIndex(value => value.toLowerCase().replace(/[^a-z]/g, '') === data.label);
      if (label < 1) { self.postMessage({}); return; }
      task.segment(image, ({ categoryMask }) => {
        if (!categoryMask) { self.postMessage({}); return; }
        const pixels = categoryMask.getAsUint8Array().slice();
        self.postMessage({ label, pixels, width: categoryMask.width, height: categoryMask.height }, [pixels.buffer]);
      });
    }
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
