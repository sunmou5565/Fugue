import { useEffect, useRef, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { Selector } from '@astryxdesign/core/Selector';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import {
  createDefaultReasoningLevels,
  type GlobalLlmSettings,
  type LlmModelConfig,
} from '@shared/schemas';
import { ReasoningLevelsEditor } from '../components/ReasoningLevelsEditor';
import layout from './WindowLayout.module.css';

interface Notice {
  status: 'error' | 'success';
  message: string;
}

function validateModels(models: LlmModelConfig[], defaultModelId: string | null): string | null {
  const seen = new Set<string>();
  for (const model of models) {
    const id = model.id.trim();
    if (!id) return '模型名称不能为空';
    if (seen.has(id)) return `模型名称重复：${id}`;
    seen.add(id);
    if (model.reasoningEnabled) {
      if (model.reasoningLevels.length === 0) {
        return `模型 ${id} 已启用推理等级，但没有任何档位`;
      }
      const labels = new Set<string>();
      for (const level of model.reasoningLevels) {
        if (!level.label.trim() || !level.value.trim()) {
          return `模型 ${id} 的推理档位名称和参数值不能为空`;
        }
        if (labels.has(level.label)) return `模型 ${id} 的推理档位名称重复：${level.label}`;
        labels.add(level.label);
      }
    }
  }
  if (defaultModelId && !seen.has(defaultModelId)) return '默认模型不在模型列表中';
  return null;
}

function nextModelId(models: LlmModelConfig[]): string {
  const used = new Set(models.map((model) => model.id));
  let index = models.length + 1;
  while (used.has(`model-${index}`)) index += 1;
  return `model-${index}`;
}

export function SettingsWindow() {
  const [settings, setSettings] = useState<GlobalLlmSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [models, setModels] = useState<LlmModelConfig[]>([]);
  const [defaultModelId, setDefaultModelId] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [fetching, setFetching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    let active = true;
    window.fugue.settings
      .get()
      .then((loaded) => {
        if (!active) return;
        setSettings(loaded);
        setBaseUrl(loaded.baseUrl);
        setModels(loaded.models);
        setDefaultModelId(loaded.defaultModelId);
        if (loaded.models.length > 0) {
          const defaultIndex = loaded.defaultModelId
            ? loaded.models.findIndex((model) => model.id === loaded.defaultModelId)
            : 0;
          setSelectedIndex(defaultIndex >= 0 ? defaultIndex : 0);
        }
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedModel = selectedIndex !== null ? (models[selectedIndex] ?? null) : null;

  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (notice) contentRef.current?.scrollTo({ top: 0 });
  }, [notice]);

  const updateSelectedModel = (updater: (model: LlmModelConfig) => LlmModelConfig): void => {
    if (selectedIndex === null) return;
    setModels((previous) =>
      previous.map((model, index) => (index === selectedIndex ? updater(model) : model)),
    );
  };

  const handleModelIdChange = (value: string): void => {
    if (selectedIndex === null) return;
    const previousId = models[selectedIndex]?.id;
    updateSelectedModel((model) => ({ ...model, id: value }));
    if (previousId && defaultModelId === previousId) setDefaultModelId(value);
  };

  const addModel = (): void => {
    const id = nextModelId(models);
    const newModel: LlmModelConfig = {
      id,
      contextWindow: 128_000,
      reasoningEnabled: false,
      reasoningLevels: createDefaultReasoningLevels(),
    };
    setModels((previous) => [...previous, newModel]);
    setSelectedIndex(models.length);
    if (!defaultModelId) setDefaultModelId(id);
    setNotice(null);
  };

  const removeSelectedModel = (): void => {
    if (selectedIndex === null) return;
    const removed = models[selectedIndex];
    const next = models.filter((_, index) => index !== selectedIndex);
    setModels(next);
    if (removed && defaultModelId === removed.id) setDefaultModelId(next[0]?.id ?? null);
    setSelectedIndex(next.length === 0 ? null : Math.min(selectedIndex, next.length - 1));
  };

  const fetchModels = async (): Promise<void> => {
    if (!baseUrl.trim()) {
      setNotice({ status: 'error', message: 'API 地址为空' });
      return;
    }
    setFetching(true);
    setNotice(null);
    try {
      const result = await window.fugue.settings.fetchModels({
        baseUrl: baseUrl.trim(),
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      });
      if (!result.ok) {
        setNotice({ status: 'error', message: result.error });
        return;
      }
      const knownIds = new Set(models.map((model) => model.id));
      const additions = result.models.filter((model) => !knownIds.has(model.id));
      const merged = [...models, ...additions];
      setModels(merged);
      setSelectedIndex((current) => {
        if (current !== null) return current;
        if (merged.length === 0) return null;
        const firstAddition = additions[0];
        const index = firstAddition
          ? merged.findIndex((model) => model.id === firstAddition.id)
          : 0;
        return index >= 0 ? index : 0;
      });
      setDefaultModelId((current) => {
        if (current && merged.some((model) => model.id === current)) return current;
        return result.models[0]?.id ?? merged[0]?.id ?? null;
      });
      setNotice({
        status: 'success',
        message:
          result.messages.join(' ') ||
          `获取成功：新增 ${additions.length} 个模型，共 ${merged.length} 个模型。`,
      });
    } catch (error) {
      setNotice({
        status: 'error',
        message: `获取模型失败：${error instanceof Error ? error.message : String(error)}`,
      });
    } finally {
      setFetching(false);
    }
  };

  const save = async (): Promise<void> => {
    if (!settings || saving) return;
    const cleanedModels = models.map((model) => ({
      ...model,
      id: model.id.trim(),
      reasoningLevels: model.reasoningLevels.map((level) => ({
        label: level.label.trim(),
        value: level.value.trim(),
      })),
    }));
    const cleanedDefaultModelId = defaultModelId?.trim() || null;
    const issue = validateModels(cleanedModels, cleanedDefaultModelId);
    if (issue) {
      setNotice({ status: 'error', message: issue });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const result = await window.fugue.settings.save({
        baseUrl: baseUrl.trim(),
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        models: cleanedModels,
        defaultModelId: cleanedDefaultModelId,
        requestTimeoutMs: settings.requestTimeoutMs,
      });
      if (!result.ok) {
        setNotice({ status: 'error', message: result.error ?? '保存失败' });
        return;
      }
      window.close();
    } catch (error) {
      setNotice({
        status: 'error',
        message: `保存失败：${error instanceof Error ? error.message : String(error)}`,
      });
    } finally {
      setSaving(false);
    }
  };

  if (loadError) {
    return (
      <div className={layout.errorScreen}>
        <Banner status="error" title="加载设置失败" description={loadError} />
      </div>
    );
  }

  if (!settings) {
    return (
      <div className={layout.loading}>
        <Spinner size="md" label="正在加载设置" />
        <Text color="secondary">正在加载设置…</Text>
      </div>
    );
  }

  const modelOptions = models.map((model, index) => ({
    value: model.id,
    label: model.id.trim() || `（未命名模型 ${index + 1}）`,
  }));
  const modelSelectOptions = models.map((model, index) => ({
    value: String(index),
    label: model.id.trim() || `（未命名模型 ${index + 1}）`,
  }));

  return (
    <div className={layout.window}>
      <header className={layout.header}>
        <Heading level={1}>Fugue 设置</Heading>
      </header>
      <div className={layout.contentPane} ref={contentRef}>
        {notice ? (
          <Banner
            status={notice.status}
            title={notice.status === 'error' ? '操作失败' : '提示'}
            description={notice.message}
            isDismissable
            onDismiss={() => setNotice(null)}
          />
        ) : null}

        <section className={layout.section} aria-labelledby="settings-connection-title">
          <Heading level={2} id="settings-connection-title">
            默认连接
          </Heading>
          <div className={layout.fields}>
            <TextInput
              label="API 地址"
              value={baseUrl}
              onChange={setBaseUrl}
              placeholder="https://api.openai.com/v1"
              autoComplete="off"
            />
            <TextInput
              label="API Key"
              type="password"
              value={apiKey}
              onChange={setApiKey}
              placeholder={settings.apiKeySet ? '已保存（留空保持不变）' : '输入 API Key'}
              autoComplete="off"
            />
          </div>
          <div className={layout.actions}>
            <Button
              variant="secondary"
              label="从地址获取模型"
              isLoading={fetching}
              isDisabled={fetching || !baseUrl.trim()}
              onClick={() => {
                void fetchModels();
              }}
            />
          </div>
        </section>
        <section className={layout.section} aria-labelledby="settings-models-title">
          <Heading level={2} id="settings-models-title">
            模型与推理
          </Heading>
          <div className={layout.fieldRow}>
            <Selector
              label="默认模型"
              options={modelOptions}
              value={defaultModelId}
              placeholder={models.length > 0 ? '选择默认模型' : '暂无模型'}
              isDisabled={models.length === 0}
              hasClear
              onChange={(value) => setDefaultModelId(value)}
            />
            <Selector
              label="编辑模型"
              options={modelSelectOptions}
              value={selectedIndex !== null ? String(selectedIndex) : null}
              placeholder={models.length > 0 ? '选择要编辑的模型' : '暂无模型'}
              isDisabled={models.length === 0}
              hasClear
              onChange={(value) => setSelectedIndex(value === null ? null : Number(value))}
            />
          </div>
          <div className={layout.actions}>
            <Button variant="secondary" size="sm" label="手动添加模型" onClick={addModel} />
            <Button
              variant="ghost"
              size="sm"
              label="删除当前模型"
              isDisabled={selectedIndex === null}
              onClick={removeSelectedModel}
            />
          </div>
          {selectedModel ? (
            <div className={layout.fields}>
              <TextInput
                label="模型名称（API 的 model 字段）"
                value={selectedModel.id}
                onChange={handleModelIdChange}
                placeholder="例如 gpt-4o-mini"
                autoComplete="off"
              />
              <NumberInput
                label="上下文窗口（tokens）"
                value={selectedModel.contextWindow}
                min={1024}
                max={100_000_000}
                step={1024}
                units="tokens"
                onChange={(value) =>
                  updateSelectedModel((model) => ({
                    ...model,
                    contextWindow: Math.max(1024, Math.round(value)),
                  }))
                }
              />
              <Switch
                label="启用推理等级"
                value={selectedModel.reasoningEnabled}
                onChange={(checked) =>
                  updateSelectedModel((model) => ({
                    ...model,
                    reasoningEnabled: checked,
                    reasoningLevels:
                      checked && model.reasoningLevels.length === 0
                        ? createDefaultReasoningLevels()
                        : model.reasoningLevels,
                  }))
                }
              />
              {selectedModel.reasoningEnabled ? (
                <ReasoningLevelsEditor
                  levels={selectedModel.reasoningLevels}
                  onChange={(levels) =>
                    updateSelectedModel((model) => ({ ...model, reasoningLevels: levels }))
                  }
                />
              ) : null}
            </div>
          ) : null}
        </section>
      </div>
      <footer className={layout.footer}>
        <Button
          variant="secondary"
          label="取消"
          isDisabled={saving}
          onClick={() => window.close()}
        />
        <Button
          variant="primary"
          label="保存"
          isLoading={saving}
          isDisabled={saving || fetching}
          onClick={() => {
            void save();
          }}
        />
      </footer>
    </div>
  );
}
