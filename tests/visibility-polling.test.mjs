import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function readAppSrc() {
  return readFileSync(path.join(repoRoot, 'src', 'App.tsx'), 'utf8').replace(/\r\n/g, '\n');
}

function createFakeBrowserEnv() {
  const docListeners = new Map();
  let nextTimerId = 1;
  const activeIntervals = new Map();

  const document = {
    visibilityState: 'visible',
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
    dispatchVisibility(state) {
      this.visibilityState = state;
      const set = docListeners.get('visibilitychange');
      if (set) {
        for (const fn of Array.from(set)) fn({ type: 'visibilitychange' });
      }
    },
    listenerCount(type) {
      return docListeners.get(type)?.size || 0;
    },
  };

  const window = {
    setInterval(fn, ms) {
      const id = nextTimerId++;
      activeIntervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) {
      activeIntervals.delete(id);
    },
    rona: null,
  };

  return {
    window,
    document,
    activeIntervals,
    tickAll() {
      for (const entry of Array.from(activeIntervals.values())) {
        entry.fn();
      }
    },
  };
}

describe('Batch 18: rona-mod-lana visibility-aware 1200ms polling guards', () => {
  it('1) detached generation status polling (~1717) pauses on visibilitychange hidden and resumes immediately on visible at 1200ms', async () => {
    const appSrc = readAppSrc();
    const startIdx = appSrc.indexOf('const stopDetachedGenPoll = useCallback(');
    const endIdx = appSrc.indexOf('const loadStudioAll = useCallback(', startIdx);
    assert.ok(startIdx > 0 && endIdx > startIdx, 'must locate detached polling block in App.tsx');

    const block = appSrc.slice(startIdx, endIdx);
    assert.ok(block.includes('window.setInterval(poll, 1200)'), 'detached poll interval must be 1200ms');
    assert.equal(
      /setInterval\([\s\S]*?,\s*(?:500|550)\s*\)/.test(block),
      false,
      'detached poll must not retain 500ms/550ms raw interval'
    );
    assert.ok(block.includes("document.addEventListener('visibilitychange', onVisibility)"));
    assert.ok(block.includes("document.removeEventListener('visibilitychange', onVisibility)"));

    // Extract reconcileActiveGenerationState active branch and execute its real TS logic in VM
    const branchStart = block.indexOf('if (candidate.active) {');
    const branchEnd = block.indexOf('if (\n        candidate.result?.dataUrl', branchStart);
    assert.ok(branchStart > 0 && branchEnd > branchStart, 'must extract active detached poll branch');
    const tsCode = `
      function createHarness(deps) {
        const {
          window,
          document,
          detachedPollTimerRef,
          detachedPollCleanupRef,
          detachedPollSeqRef,
          isMountedRef,
          localGeneratingRef,
          highWaterPercentRef,
          activeRunHiresFixRef,
          applyDetachedProgress,
          applyRecoveredGenerationResult,
          setGenerating,
          setGenStartedAt,
          setProgress,
          setBatchProgress,
          setGenRunStatus,
          setNotice,
        } = deps;
        const stopDetachedGenPoll = () => {
          detachedPollSeqRef.current += 1;
          if (detachedPollCleanupRef.current) {
            const cleanup = detachedPollCleanupRef.current;
            detachedPollCleanupRef.current = null;
            cleanup();
          }
          if (detachedPollTimerRef.current !== null) {
            window.clearInterval(detachedPollTimerRef.current);
            detachedPollTimerRef.current = null;
          }
        };
        const run = (candidate) => {
          ${block.slice(branchStart, branchEnd)}
        };
        return { run, stopDetachedGenPoll };
      }
      createHarness;
    `;
    const jsCode = ts.transpileModule(tsCode, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    }).outputText;

    const env = createFakeBrowserEnv();
    let getStateCalls = 0;
    env.window.rona = {
      images: {
        async getGenerationState() {
          getStateCalls += 1;
          return { active: true, progress: { percent: 50 } };
        },
      },
    };

    const createHarness = vm.runInNewContext(jsCode, { Promise, Date, RegExp });
    const harness = createHarness({
      window: env.window,
      document: env.document,
      detachedPollTimerRef: { current: null },
      detachedPollCleanupRef: { current: null },
      detachedPollSeqRef: { current: 0 },
      isMountedRef: { current: true },
      localGeneratingRef: { current: false },
      highWaterPercentRef: { current: 0 },
      activeRunHiresFixRef: { current: false },
      applyDetachedProgress: () => {},
      applyRecoveredGenerationResult: () => {},
      setGenerating: () => {},
      setGenStartedAt: () => {},
      setProgress: () => {},
      setBatchProgress: () => {},
      setGenRunStatus: () => {},
      setNotice: () => {},
    });

    harness.run({ active: true, progress: { percent: 10 } });
    assert.equal(env.activeIntervals.size, 1);
    assert.equal(Array.from(env.activeIntervals.values())[0].ms, 1200);
    assert.equal(env.document.listenerCount('visibilitychange'), 1);

    // Visible tick polls
    env.tickAll();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(getStateCalls, 1);

    // Hidden pauses polling completely
    env.document.dispatchVisibility('hidden');
    assert.equal(env.activeIntervals.size, 0, 'hidden must clear detached poll timer');
    env.tickAll();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(getStateCalls, 1, 'no detached poll call should fire while hidden');

    // Visible immediately resumes + polls once and re-arms 1200ms timer
    env.document.dispatchVisibility('visible');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(getStateCalls, 2, 'visible resume must trigger immediate detached poll');
    assert.equal(env.activeIntervals.size, 1, 'visible resume must re-arm detached poll timer');
    assert.equal(Array.from(env.activeIntervals.values())[0].ms, 1200);

    // Stop cleans up timer and visibility listener
    harness.stopDetachedGenPoll();
    assert.equal(env.activeIntervals.size, 0);
    assert.equal(env.document.listenerCount('visibilitychange'), 0);
  });

  it('2) PC server GGUF conversion polling (~4363) pauses on visibilitychange hidden and resumes immediately on visible at 1200ms', async () => {
    const appSrc = readAppSrc();
    const marker = '// Poll PC server GGUF quantization conversion status while running';
    const startIdx = appSrc.indexOf(marker);
    const endIdx = appSrc.indexOf('const handleStartPcServerModelConvert =', startIdx);
    assert.ok(startIdx > 0 && endIdx > startIdx, 'must locate PC GGUF convert poll effect in App.tsx');

    const block = appSrc.slice(startIdx, endIdx);
    assert.ok(block.includes('1200'), 'PC GGUF convert polling interval must be 1200ms');
    assert.equal(
      /setInterval\([\s\S]*?,\s*550\s*\)/.test(block),
      false,
      'PC GGUF convert poll must not retain 550ms raw interval'
    );
    assert.ok(block.includes("document.addEventListener('visibilitychange', onVisibility)"));
    assert.ok(block.includes("document.removeEventListener('visibilitychange', onVisibility)"));

    const effectStart = block.indexOf('useEffect(() => {');
    const bodyStart = effectStart + 'useEffect(() => {'.length;
    const bodyEnd = block.lastIndexOf('}, [handleSelectServerSdModel, pcConvertJob, refreshServerCatalog]);');
    assert.ok(effectStart > 0 && bodyEnd > bodyStart, 'must extract PC convert effect body');

    const tsCode = `
      function runEffect(deps) {
        const {
          window,
          document,
          pcConvertJob,
          setPcConvertJob,
          handledPcConvertDoneRef,
          refreshServerCatalog,
          handleSelectServerSdModel,
          setNotice,
        } = deps;
        ${block.slice(bodyStart, bodyEnd)}
      }
      runEffect;
    `;
    const jsCode = ts.transpileModule(tsCode, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    }).outputText;

    const env = createFakeBrowserEnv();
    let convertStatusCalls = 0;
    env.window.rona = {
      models: {
        async getSdConvertStatus() {
          convertStatusCalls += 1;
          return {
            ok: true,
            job: {
              id: 'conv-1',
              status: 'running',
              stage: 'quantizing',
              stageLabel: '양자화 중',
              percent: 55,
              message: 'working',
              weightType: 'q4_k',
            },
          };
        },
      },
      ui: { toast: async () => {} },
    };

    const runEffect = vm.runInNewContext(jsCode, { Promise, String, Boolean });
    const cleanup = runEffect({
      window: env.window,
      document: env.document,
      pcConvertJob: {
        id: 'conv-1',
        status: 'running',
        weightType: 'q4_k',
        sourceDisplayName: 'Model',
        sourceFileName: 'model.safetensors',
      },
      setPcConvertJob: () => {},
      handledPcConvertDoneRef: { current: '' },
      refreshServerCatalog: async () => {},
      handleSelectServerSdModel: async () => {},
      setNotice: () => {},
    });

    assert.equal(typeof cleanup, 'function');
    assert.equal(env.activeIntervals.size, 1);
    assert.equal(Array.from(env.activeIntervals.values())[0].ms, 1200);
    assert.equal(env.document.listenerCount('visibilitychange'), 1);

    // Visible tick polls
    env.tickAll();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(convertStatusCalls, 1);

    // Hidden pauses polling completely
    env.document.dispatchVisibility('hidden');
    assert.equal(env.activeIntervals.size, 0, 'hidden must clear PC GGUF convert poll timer');
    env.tickAll();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(convertStatusCalls, 1, 'no convert status poll should fire while hidden');

    // Visible resumes + immediately catches up
    env.document.dispatchVisibility('visible');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(convertStatusCalls, 2, 'visible resume must trigger immediate convert status poll');
    assert.equal(env.activeIntervals.size, 1, 'visible resume must re-arm convert status timer');
    assert.equal(Array.from(env.activeIntervals.values())[0].ms, 1200);

    // Cleanup removes timer and listener
    cleanup();
    assert.equal(env.activeIntervals.size, 0);
    assert.equal(env.document.listenerCount('visibilitychange'), 0);
  });
});
