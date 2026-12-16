/* Only the model assets are downloaded. Input and output stay in this browser. */
const DEPTH_MODEL = 'onnx-community/depth-anything-v2-small';
const DEPTH_REVISION = '4472b7362082ad9968fee890ca0f1e5aca36b93d';
let runtime;
let model;

async function loadDepthModel() {
  runtime = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js');
  runtime.env.allowLocalModels = false;
  runtime.env.backends.onnx.wasm.numThreads = 1;
  runtime.env.backends.onnx.wasm.proxy = false;
  model = await runtime.AutoModelForDepthEstimation.from_pretrained(DEPTH_MODEL, {
    revision: DEPTH_REVISION, device: 'wasm', dtype: 'q8'
  });
}

function prepareDepthFrame(image) {
  // The capture canvas supplies a 14-aligned frame at the inference size.
  const { width, height, data: rgba } = image;
  const area = width * height;
  const data = new Float32Array(3 * area);
  // RGB normalization from the checkpoint's preprocessor configuration.
  for (let i = 0; i < area; i++) {
    data[i] = (rgba[4 * i] / 255 - 0.485) / 0.229;
    data[area + i] = (rgba[4 * i + 1] / 255 - 0.456) / 0.224;
    data[2 * area + i] = (rgba[4 * i + 2] / 255 - 0.406) / 0.225;
  }
  return new runtime.Tensor('float32', data, [1, 3, height, width]);
}

self.onmessage = async ({ data: { image } }) => {
  let input;
  let tensor;
  try {
    if (!model) await loadDepthModel();
    const start = performance.now();
    input = prepareDepthFrame(image);
    ({ predicted_depth: tensor } = await model({ pixel_values: input }));
    const [height, width] = tensor.dims.slice(-2);
    const mapWidth = 80;
    const mapHeight = 60;
    const values = new Float32Array(mapWidth * mapHeight);
    for (let row = 0; row < mapHeight; row++) {
      const y = Math.min(height - 1, Math.floor((row + 0.5) * height / mapHeight));
      for (let col = 0; col < mapWidth; col++) {
        const x = Math.min(width - 1, Math.floor((col + 0.5) * width / mapWidth));
        values[row * mapWidth + col] = tensor.data[y * width + x];
      }
    }
    self.postMessage({ values, width: mapWidth, height: mapHeight, inferenceMs: performance.now() - start },
      [values.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message });
  } finally {
    input?.dispose();
    tensor?.dispose();
  }
};
