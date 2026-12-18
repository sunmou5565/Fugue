import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import type { ReasoningLevel } from '@shared/schemas';
import { PlusIcon, TrashIcon } from './Icons';
import styles from './ReasoningLevelsEditor.module.css';

interface Props {
  levels: ReasoningLevel[];
  onChange: (levels: ReasoningLevel[]) => void;
  isDisabled?: boolean;
}

function nextLevelName(levels: ReasoningLevel[]): string {
  const used = new Set(levels.map((level) => level.label.toLowerCase()));
  const presets = ['low', 'medium', 'high', 'max', 'minimal'];
  for (const preset of presets) {
    if (!used.has(preset)) return preset;
  }
  let index = levels.length + 1;
  while (used.has(`level-${index}`)) index += 1;
  return `level-${index}`;
}

export function ReasoningLevelsEditor({ levels, onChange, isDisabled = false }: Props) {
  const update = (index: number, patch: Partial<ReasoningLevel>): void => {
    onChange(levels.map((level, i) => (i === index ? { ...level, ...patch } : level)));
  };

  return (
    <div className={styles.editor}>
      <div className={styles.head}>
        <Text type="supporting" color="secondary">
          档位
        </Text>
        <Text type="supporting" color="secondary">
          API 参数值
        </Text>
        <span />
      </div>
      {levels.map((level, index) => (
        <div className={styles.row} key={index}>
          <TextInput
            label={`档位 ${index + 1}`}
            isLabelHidden
            size="sm"
            value={level.label}
            placeholder="例如 low"
            onChange={(value) => update(index, { label: value })}
            isDisabled={isDisabled}
          />
          <TextInput
            label={`API 参数值 ${index + 1}`}
            isLabelHidden
            size="sm"
            value={level.value}
            placeholder="例如 low"
            onChange={(value) => update(index, { value })}
            isDisabled={isDisabled}
          />
          <IconButton
            variant="ghost"
            size="sm"
            label={`删除档位 ${index + 1}`}
            icon={<TrashIcon size={16} />}
            isDisabled={isDisabled || levels.length <= 1}
            onClick={() => onChange(levels.filter((_, i) => i !== index))}
          />
        </div>
      ))}
      <div className={styles.addRow}>
        <Button
          variant="secondary"
          size="sm"
          label="添加档位"
          icon={<PlusIcon />}
          isDisabled={isDisabled || levels.length >= 30}
          onClick={() => {
            const name = nextLevelName(levels);
            onChange([...levels, { label: name, value: name }]);
          }}
        />
      </div>
    </div>
  );
}
