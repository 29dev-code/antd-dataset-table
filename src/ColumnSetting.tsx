import { HolderOutlined, SettingOutlined } from "@ant-design/icons";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button, Checkbox, Popover, Tooltip } from "antd";
import React, { useCallback, useMemo, useRef, useState } from "react";
import type { ColumnConfig, ColumnSettingConfig } from "./types";

type ZoneId = "left" | "normal" | "right";
type Zones = Record<ZoneId, ColumnConfig[]>;

const ZONE_IDS: ZoneId[] = ["left", "normal", "right"];
const ZONE_DROPPABLE_PREFIX = "__zone__:";
const ROW_HEIGHT = 32;

const DEFAULT_LABELS: Record<ZoneId, string> = { left: "左固定", normal: "不固定", right: "右固定" };

const ZONE_HINTS: Record<ZoneId, string> = {
  left: "横向滚动时吸附在左侧",
  normal: "随内容一起横向滚动",
  right: "横向滚动时吸附在右侧",
};

interface ColumnSettingProps {
  columnConfigs: ColumnConfig[];
  onChange: (configs: ColumnConfig[]) => void;
  onReset: () => void;
  settingConfig?: ColumnSettingConfig;
}

function splitConfigs(configs: ColumnConfig[], allowFixed: boolean): Zones {
  const zones: Zones = { left: [], normal: [], right: [] };
  if (!allowFixed) {
    zones.normal = configs;
    return zones;
  }
  for (const config of configs) {
    if (config.fixed === "left") zones.left.push(config);
    else if (config.fixed === "right") zones.right.push(config);
    else zones.normal.push(config);
  }
  return zones;
}

/** 面板顺序 → 配置数组: 左区在前, 右区在后, fixed 由区决定 */
function flattenZones(zones: Zones, allowFixed: boolean): ColumnConfig[] {
  if (!allowFixed) return zones.normal;
  return [
    ...zones.left.map((config) => ({ ...config, fixed: "left" as const })),
    ...zones.normal.map((config) => ({ ...config, fixed: undefined })),
    ...zones.right.map((config) => ({ ...config, fixed: "right" as const })),
  ];
}

function findZoneId(zones: Zones, id: UniqueIdentifier): ZoneId | null {
  const key = String(id);
  for (const zoneId of ZONE_IDS) {
    if (zones[zoneId].some((config) => config.key === key)) return zoneId;
  }
  return null;
}

function parseDroppableZone(id: UniqueIdentifier): ZoneId | null {
  const value = String(id);
  if (!value.startsWith(ZONE_DROPPABLE_PREFIX)) return null;
  const zoneId = value.slice(ZONE_DROPPABLE_PREFIX.length) as ZoneId;
  return ZONE_IDS.includes(zoneId) ? zoneId : null;
}

function toSignature(configs: ColumnConfig[]): string {
  return configs.map((config) => `${config.key}:${config.fixed ?? ""}:${config.visible ? 1 : 0}`).join("|");
}

interface SortableItemProps {
  config: ColumnConfig;
  onVisibleChange: (key: string, visible: boolean) => void;
}

const SortableItem = React.memo(function SortableItem({ config, onVisibleChange }: SortableItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: config.key });

  return (
    <div
      ref={setNodeRef}
      className="dtable-setting-item"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        height: ROW_HEIGHT,
        padding: "0 6px",
        // 拖动中的项由 DragOverlay 承载, 原位只留残影, 因此不再跟随位移
        transform: isDragging ? undefined : CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.3 : 1,
      }}
    >
      <span
        {...attributes}
        {...listeners}
        className="dtable-setting-handle"
        style={{ display: "flex", alignItems: "center", padding: 2, borderRadius: 4 }}
        aria-label={`拖动调整 ${config.title} 的位置或固定状态`}
      >
        <HolderOutlined style={{ fontSize: 12 }} />
      </span>
      <span
        style={{
          flex: 1,
          minWidth: 0,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          fontSize: 13,
          opacity: config.visible ? 1 : 0.45,
        }}
        title={config.title}
      >
        {config.title}
      </span>
      <Checkbox
        checked={config.visible}
        onChange={(event) => onVisibleChange(config.key, event.target.checked)}
        aria-label={`显示 ${config.title}`}
      />
    </div>
  );
});

interface ZoneAreaProps {
  zoneId: ZoneId;
  label: string;
  hint: string;
  items: ColumnConfig[];
  onVisibleChange: (key: string, visible: boolean) => void;
}

function ZoneArea({ zoneId, label, hint, items, onVisibleChange }: ZoneAreaProps) {
  const { setNodeRef, isOver } = useDroppable({ id: `${ZONE_DROPPABLE_PREFIX}${zoneId}` });

  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 500 }}>{label}</span>
        <Tooltip title={hint} placement="left">
          <span style={{ fontSize: 11, opacity: 0.45, cursor: "default" }}>{items.length}</span>
        </Tooltip>
      </div>
      <div
        ref={setNodeRef}
        className="dtable-setting-zone"
        data-over={isOver}
        style={{
          minHeight: ROW_HEIGHT + 8,
          padding: 4,
          borderRadius: 8,
          border: "1px dashed rgba(128,128,128,.35)",
        }}
      >
        {/* 每个区独立滚动: 列多时三个区的标题始终可见, 跨区拖动不用先滚到别处 */}
        <div style={{ maxHeight: ROW_HEIGHT * 4 + 8, overflowY: "auto" }}>
          <SortableContext id={zoneId} items={items.map((item) => item.key)} strategy={verticalListSortingStrategy}>
            {items.map((item) => (
              <SortableItem key={item.key} config={item} onVisibleChange={onVisibleChange} />
            ))}
          </SortableContext>
          {items.length === 0 && (
            <div
              style={{
                height: ROW_HEIGHT,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 12,
                opacity: 0.35,
              }}
            >
              拖到此区域
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const ColumnSetting: React.FC<ColumnSettingProps> = ({ columnConfigs, onChange, onReset, settingConfig }) => {
  const allowFixed = settingConfig?.allowFixed !== false;
  const labels = useMemo<Record<ZoneId, string>>(() => ({ ...DEFAULT_LABELS, ...settingConfig?.zoneLabels }), [settingConfig]);

  const zones = useMemo(() => splitConfigs(columnConfigs, allowFixed), [columnConfigs, allowFixed]);

  // 传感器回调里读最新 props, 避免因 props 变化重建 DndContext 的处理链
  const zonesRef = useRef(zones);
  zonesRef.current = zones;
  const columnConfigsRef = useRef(columnConfigs);
  columnConfigsRef.current = columnConfigs;
  const allowFixedRef = useRef(allowFixed);
  allowFixedRef.current = allowFixed;

  // 拖动期间的临时工作副本: 跨区搬运要即时反馈, 松手才提交给父组件
  const [dragZones, setDragZones] = useState<Zones | null>(null);
  const dragZonesRef = useRef<Zones | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const working = dragZones ?? zones;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // 指针优先: 指针落在哪个区域就投到哪个区域, 比纯中心点判定更可控
  const collisionDetection = useCallback<CollisionDetection>((args) => {
    const pointerCollisions = pointerWithin(args);
    return pointerCollisions.length > 0 ? pointerCollisions : rectIntersection(args);
  }, []);

  const handleVisibleChange = useCallback(
    (key: string, visible: boolean) => {
      const current = columnConfigsRef.current;
      if (current.find((config) => config.key === key)?.visible === visible) return;
      onChange(current.map((config) => (config.key === key ? { ...config, visible } : config)));
    },
    [onChange]
  );

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const snapshot = splitConfigs(columnConfigsRef.current, allowFixedRef.current);
      dragZonesRef.current = snapshot;
      setDragZones(snapshot);
      setActiveKey(String(event.active.id));
    },
    []
  );

  const handleDragOver = useCallback((event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const base = dragZonesRef.current ?? zonesRef.current;
    const fromZone = findZoneId(base, active.id);
    const toZone = findZoneId(base, over.id) ?? parseDroppableZone(over.id);
    if (!fromZone || !toZone || fromZone === toZone) return;

    const sourceItems = [...base[fromZone]];
    const targetItems = [...base[toZone]];
    const sourceIndex = sourceItems.findIndex((config) => config.key === String(active.id));
    if (sourceIndex < 0) return;
    const [moved] = sourceItems.splice(sourceIndex, 1);
    const overIndex = targetItems.findIndex((config) => config.key === String(over.id));
    targetItems.splice(overIndex >= 0 ? overIndex : targetItems.length, 0, moved);

    const next: Zones = { ...base, [fromZone]: sourceItems, [toZone]: targetItems };
    dragZonesRef.current = next;
    setDragZones(next);
  }, []);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      const base = dragZonesRef.current ?? zonesRef.current;
      let next = base;

      const fromZone = findZoneId(base, active.id);
      if (fromZone && over) {
        const toZone = findZoneId(base, over.id) ?? parseDroppableZone(over.id);
        if (toZone === fromZone && String(active.id) !== String(over.id)) {
          const items = base[fromZone];
          const oldIndex = items.findIndex((config) => config.key === String(active.id));
          const newIndex = items.findIndex((config) => config.key === String(over.id));
          if (oldIndex >= 0 && newIndex >= 0) {
            next = { ...base, [fromZone]: arrayMove(items, oldIndex, newIndex) };
          }
        }
      }

      dragZonesRef.current = null;
      setDragZones(null);
      setActiveKey(null);

      const flattened = flattenZones(next, allowFixedRef.current);
      // 顺序 / 固定状态 / 显隐都没变就不打扰父组件, 省掉一次全表重渲染与持久化写入
      if (toSignature(flattened) === toSignature(columnConfigsRef.current)) return;
      onChange(flattened);
    },
    [onChange]
  );

  const handleDragCancel = useCallback(() => {
    dragZonesRef.current = null;
    setDragZones(null);
    setActiveKey(null);
  }, []);

  const activeConfig = useMemo(() => {
    if (!activeKey) return null;
    for (const zoneId of ZONE_IDS) {
      const found = working[zoneId].find((config) => config.key === activeKey);
      if (found) return found;
    }
    return null;
  }, [activeKey, working]);

  const content = useMemo(
    () => (
      <div style={{ width: 288 }}>
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div style={{ maxHeight: 420, overflowY: "auto", paddingRight: 2 }}>
            {ZONE_IDS.filter((zoneId) => allowFixed || zoneId === "normal").map((zoneId) => (
              <ZoneArea
                key={zoneId}
                zoneId={zoneId}
                label={labels[zoneId]}
                hint={ZONE_HINTS[zoneId]}
                items={working[zoneId]}
                onVisibleChange={handleVisibleChange}
              />
            ))}
          </div>
          <DragOverlay dropAnimation={null}>
            {activeConfig ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  height: ROW_HEIGHT,
                  padding: "0 8px",
                  fontSize: 13,
                  borderRadius: 6,
                  background: "rgba(22,119,255,.12)",
                  border: "1px solid rgba(22,119,255,.5)",
                  cursor: "grabbing",
                }}
              >
                <HolderOutlined style={{ fontSize: 12, opacity: 0.6 }} />
                {activeConfig.title}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>

        <Button size="small" block style={{ marginTop: 10 }} onClick={onReset}>
          重置
        </Button>
      </div>
    ),
    [
      sensors,
      collisionDetection,
      handleDragStart,
      handleDragOver,
      handleDragEnd,
      handleDragCancel,
      allowFixed,
      labels,
      working,
      handleVisibleChange,
      activeConfig,
      onReset,
    ]
  );

  return (
    <Popover content={content} placement="topRight" trigger="click" destroyOnHidden={true}>
      <Button type="default" icon={<SettingOutlined />} />
    </Popover>
  );
};

export default ColumnSetting;
