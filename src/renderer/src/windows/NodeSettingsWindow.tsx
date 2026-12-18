import { useEffect, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { Selector } from '@astryxdesign/core/Selector';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import type { NodeSettingsBootstrap } from '@shared/api';
import {
  createDefaultReasoningLevels,
  type LlmModelConfig,
  type LlmNodeData,
} from '@shared/schemas';
import { ReasoningLevelsEditor } from '../components/ReasoningLevelsEditor';
import layout from './WindowLayout.module.css';

interface Notice {
  status: 'error' | 'success';
  message: string;
}

function validReasoningSelection(
  model: LlmModelConfig | undefined,
  current: string | null,
): string | null {
  if (!model?.reasoningEnabled || !current) return null;
  return model.reasoningLevels.some((level) => level.label === current) ? current : null;
}

function validateModel(model: LlmModelConfig): string | null {
  if (!model.id.trim()) return '模型名称不能为空';
  if (model.reasoningEnabled) {
    if (model.reasoningLevels.length === 0) return '已启用推理等级，但没有任何档位';
    const labels = new Set<string>();
    for (const level of model.reasoningLevels) {
      if (!level.label.trim() || !level.value.trim()) return '推理档位的名称和参数值不能为空';
      if (labels.has(level.label)) return `推理档位名称重复：${level.label}`;
      labels.add(level.label);
    }
  }
  return null;
}

export function NodeSettingsWindow() {
  const [bootstrap, setBootstrap] = useState<NodeSettingsBootstrap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [useGlobal, setUseGlobal] = useState(true);
  const [baseUrlOverride, setBaseUrlOverride] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [hasCustomApiKey, setHasCustomApiKey] = useState(false);
  const [clearKeyRequested, setClearKeyRequested] = useState(false);
  const [modelOverride, setModelOverride] = useState<LlmModelConfig | null>(null);
  const [reasoningLevel, setReasoningLevel] = useState<string | null>(null);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    let active = true;
    window.fugue.nodeSettings
      .getBootstrap()
      .then((loaded) => {
        if (!active) return;
        setBootstrap(loaded);
        setUseGlobal(loaded.data.useGlobal);
        setBaseUrlOverride(loaded.data.baseUrlOverride ?? '');
        setHasCustomApiKey(loaded.hasCustomApiKey);
        setSystemPrompt(loaded.data.systemPrompt ?? '');
        setReasoningLevel(loaded.data.reasoningLevel ?? null);
        if (loaded.data.useGlobal) {
          setModelOverride(null);
        } else {
          setModelOverride(
            loaded.data.modelOverride ?? {
              id: '',
              contextWindow: 128_000,
              reasoningEnabled: false,
              reasoningLevels: createDefaultReasoningLevels(),
            },
          );
        }
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      active = false;
    };
  }, []);

  if (loadError) {
    return (
      <div className={layout.errorScreen}>
        <Banner status="error" title="加载节点设置失败" description={loadError} />
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div className={layout.loading}>
        <Spinner size="md" label="正在加载节点设置" />
        <Text color="secondary">正在加载节点设置…</Text>
      </div>
    );
  }

  const globalDefaultModel = bootstrap.settings.models.find(
    (model) => model.id === bootstrap.settings.defaultModelId,
  );
  const effectiveModel = useGlobal ? globalDefaultModel : (modelOverride ?? undefined);
  const reasoningOptions = effectiveModel?.reasoningEnabled
    ? effectiveModel.reasoningLevels.map((level) => ({
        value: level.label,
        label: `${level.label} → ${level.value}`,
      }))
    : [];
  const selectedReasoning = validReasoningSelection(effectiveModel, reasoningLevel);

  const updateModelOverride = (updater: (model: LlmModelConfig) => LlmModelConfig): void => {
    setModelOverride((previous) => (previous ? updater(previous) : previous));
  };

  const submit = async (): Promise<void> => {
    if (saving) return;
    if (!useGlobal) {
      if (!modelOverride) {
        setNotice({ status: 'error', message: '独立模型设置不完整' });
        return;
      }
      const issue = validateModel(modelOverride);
      if (issue) {
        setNotice({ status: 'error', message: issue });
        return;
      }
    }
    const data: LlmNodeData = {
      useGlobal,
      reasoningLevel: validReasoningSelection(effectiveModel, reasoningLevel),
      systemPrompt,
    };
    if (!useGlobal && modelOverride) {
      const cleanModel: LlmModelConfig = {
        id: modelOverride.id.trim(),
        contextWindow: modelOverride.contextWindow,
        reasoningEnabled: modelOverride.reasoningEnabled,
        reasoningLevels: modelOverride.reasoningLevels.map((level) => ({
          label: level.label.trim(),
          value: level.value.trim(),
        })),
      };
      if (modelOverride.maxOutputTokens) cleanModel.maxOutputTokens = modelOverride.maxOutputTokens;
      data.modelOverride = cleanModel;
      if (baseUrlOverride.trim()) data.baseUrlOverride = baseUrlOverride.trim();
    }
    setSaving(true);
    setNotice(null);
    try {
      await window.fugue.nodeSettings.submit({
        data,
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        ...(!apiKey.trim() && clearKeyRequested ? { clearApiKey: true } : {}),
      });
    } catch (error) {
      setSaving(false);
      setNotice({
        status: 'error',
        message: `保存失败：${error instanceof Error ? error.message : String(error)}`,
      });
    }
  };

  return (
    <div className={layout.window}>
      <header className={layout.header}>
        <Heading level={1}>LLM 节点设置</Heading>
      </header>
      <div className={layout.body}>
        {notice ? (
          <Banner
            status={notice.status}
            title={notice.status === 'error' ? '操作失败' : '提示'}
            description={notice.message}
            isDismissable
            onDismiss={() => setNotice(null)}
          />
        ) : null}

        <section className={layout.section}>
          <div className={layout.sectionHeader}>
            <Text weight="semibold">模型来源</Text>
            <Text type="supporting" color="secondary">
              当前全局默认模型：{globalDefaultModel?.id ?? '未配置'}
            </Text>
          </div>
          <Switch
            label="使用全局默认模型"
            value={useGlobal}
            onChange={(checked) => {
              setUseGlobal(checked);
              if (!checked && !modelOverride) {
                setModelOverride({
                  id: '',
                  contextWindow: 128_000,
                  reasoningEnabled: false,
                  reasoningLevels: createDefaultReasoningLevels(),
                });
              }
            }}
          />
          {!useGlobal && modelOverride ? (
            <div className={layout.fields}>
              <TextInput
                label="API 地址（节点独立）"
                value={baseUrlOverride}
                onChange={setBaseUrlOverride}
                placeholder={
                  bootstrap.settings.baseUrl
                    ? `留空沿用全局：${bootstrap.settings.baseUrl}`
                    : 'https://api.openai.com/v1'
                }
                autoComplete="off"
              />
              <TextInput
                label="API Key（可选）"
                type="password"
                value={apiKey}
                onChange={(value) => {
                  setApiKey(value);
                  if (value.trim()) setClearKeyRequested(false);
                }}
                placeholder={
                  hasCustomApiKey && !clearKeyRequested
                    ? '已保存独立 Key（留空保持不变）'
                    : '留空使用全局 Key'
                }
                autoComplete="off"
              />
              {hasCustomApiKey ? (
                <div className={layout.actions}>
                  <Button
                    variant="ghost"
                    size="sm"
                    label={clearKeyRequested ? '保存后将清除独立 Key' : '清除独立 API Key'}
                    isDisabled={clearKeyRequested}
                    onClick={() => {
                      setClearKeyRequested(true);
                      setApiKey('');
                    }}
                  />
                </div>
              ) : null}
              <TextInput
                label="模型名称（API 的 model 字段）"
                value={modelOverride.id}
                onChange={(value) => updateModelOverride((model) => ({ ...model, id: value }))}
                placeholder="例如 deepseek-chat"
                autoComplete="off"
              />
              <NumberInput
                label="上下文窗口（tokens）"
                value={modelOverride.contextWindow}
                min={1024}
                max={100_000_000}
                step={1024}
                units="tokens"
                onChange={(value) =>
                  updateModelOverride((model) => ({
                    ...model,
                    contextWindow: Math.max(1024, Math.round(value)),
                  }))
                }
              />
              <Switch
                label="启用推理等级"
                value={modelOverride.reasoningEnabled}
                onChange={(checked) =>
                  updateModelOverride((model) => ({
                    ...model,
                    reasoningEnabled: checked,
                    reasoningLevels:
                      checked && model.reasoningLevels.length === 0
                        ? createDefaultReasoningLevels()
                        : model.reasoningLevels,
                  }))
                }
              />
              {modelOverride.reasoningEnabled ? (
                <ReasoningLevelsEditor
                  levels={modelOverride.reasoningLevels}
                  onChange={(levels) =>
                    updateModelOverride((model) => ({ ...model, reasoningLevels: levels }))
                  }
                />
              ) : null}
            </div>
          ) : null}
        </section>

        <section className={layout.section}>
          <div className={layout.sectionHeader}>
            <Text weight="semibold">节点行为</Text>
          </div>
          <Selector
            label="推理等级"
            options={reasoningOptions}
            value={selectedReasoning}
            hasClear
            placeholder={effectiveModel?.reasoningEnabled ? '不指定' : '未启用推理'}
            emptyText="没有可用档位"
            isDisabled={!effectiveModel?.reasoningEnabled}
            onChange={(value) => setReasoningLevel(value)}
          />
          <TextArea
            label="系统提示词（可选）"
            value={systemPrompt}
            onChange={setSystemPrompt}
            rows={4}
          />
        </section>
      </div>
      <footer className={layout.footer}>
        <Button
          variant="secondary"
          label="取消"
          isDisabled={saving}
          onClick={() => {
            void window.fugue.nodeSettings.cancel();
          }}
        />
        <Button
          variant="primary"
          label="保存"
          isLoading={saving}
          isDisabled={saving}
          onClick={() => {
            void submit();
          }}
        />
      </footer>
    </div>
  );
}
