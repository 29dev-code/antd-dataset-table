import { EyeInvisibleOutlined, EyeOutlined, HolderOutlined, SettingOutlined } from "@ant-design/icons";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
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
import { Button, Popover } from "antd";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ColumnConfig, ColumnSettingConfig } from "./types";

type ZoneId = "left" | "normal" | "right";
type Zones = Record<ZoneId, ColumnConfig[]>;

const ZONE_IDS: ZoneId[] = ["left", "normal", "right"];
const ZONE_DROPPABLE_PREFIX = "__zone__:";

const DEFAULT_LABELS: Record<ZoneId, string> = { left: "左固定", normal: "不固定", right: "右固定" };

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
      className="dts-item"
      data-hidden={!config.visible}
      style={{
        // 拖动中的项由 body 上的浮层承载, 原位只留残影, 因此不再跟随位移
        transform: isDragging ? undefined : CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.28 : 1,
      }}
    >
      <span
        {...attributes}
        {...listeners}
        className="dts-handle"
        aria-label={`拖动调整 ${config.title} 的位置或固定状态`}
      >
        <HolderOutlined style={{ fontSize: 12 }} />
      </span>
      <span className="dts-name" title={config.title}>
        {config.title}
      </span>
      <button
        type="button"
        className="dts-eye"
        aria-label={config.visible ? `隐藏 ${config.title}` : `显示 ${config.title}`}
        aria-pressed={config.visible}
        title={config.visible ? "隐藏该列" : "显示该列"}
        onClick={() => onVisibleChange(config.key, !config.visible)}
      >
        {config.visible ? <EyeOutlined style={{ fontSize: 13 }} /> : <EyeInvisibleOutlined style={{ fontSize: 13 }} />}
      </button>
    </div>
  );
});

interface ZoneAreaProps {
  zoneId: ZoneId;
  label: string;
  items: ColumnConfig[];
  onVisibleChange: (key: string, visible: boolean) => void;
}

function ZoneArea({ zoneId, label, items, onVisibleChange }: ZoneAreaProps) {
  const { setNodeRef, isOver } = useDroppable({ id: `${ZONE_DROPPABLE_PREFIX}${zoneId}` });

  // 列多时区内滚动: 滚动条在 macOS 上是覆盖式的, 静止时看不见, 用底部渐隐提示还有内容
  const listRef = useRef<HTMLDivElement | null>(null);
  const [overflow, setOverflow] = useState(false);
  const [atEnd, setAtEnd] = useState(false);

  useLayoutEffect(() => {
    const element = listRef.current;
    if (!element) return;
    const update = () => {
      const scrollable = element.scrollHeight - element.clientHeight > 1;
      setOverflow(scrollable);
      setAtEnd(!scrollable || element.scrollHeight - element.scrollTop - element.clientHeight <= 2);
    };
    update();
  }, [items.length]);

  const handleScroll = useCallback(() => {
    const element = listRef.current;
    if (!element) return;
    setAtEnd(element.scrollHeight - element.scrollTop - element.clientHeight <= 2);
  }, []);

  return (
    <section className="dts-zone" data-fixed={zoneId !== "normal"}>
      <header className="dts-zone-head">
        <span className="dts-rail" aria-hidden="true" />
        <span className="dts-zone-label">{label}</span>
        <span className="dts-zone-count">{items.length}</span>
      </header>
      <div ref={setNodeRef} className="dts-drop" data-over={isOver}>
        {/* 每个区独立滚动: 列多时三个区的标题始终可见, 跨区拖动不用先滚到别处 */}
        <div
          ref={listRef}
          className="dts-list"
          data-overflow={overflow}
          data-at-end={atEnd}
          onScroll={handleScroll}
        >
          <SortableContext id={zoneId} items={items.map((item) => item.key)} strategy={verticalListSortingStrategy}>
            {items.map((item) => (
              <SortableItem key={item.key} config={item} onVisibleChange={onVisibleChange} />
            ))}
          </SortableContext>
          {items.length === 0 && <div className="dts-empty">拖动列到此区域</div>}
        </div>
      </div>
    </section>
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
  const [dragging, setDragging] = useState(false);
  // 拖动浮层手动挂到 body: 面板在 Popover 里, 祖先的 transform 会让 position:fixed 失效
  const overlayRef = useRef<HTMLDivElement | null>(null);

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

  const positionOverlay = useCallback((rect: { left: number; top: number; width: number; height: number }) => {
    const element = overlayRef.current;
    if (!element) return;
    element.style.width = `${Math.round(rect.width)}px`;
    element.style.height = `${Math.round(rect.height)}px`;
    element.style.transform = `translate3d(${Math.round(rect.left)}px, ${Math.round(rect.top)}px, 0)`;
  }, []);

  const removeOverlay = useCallback(() => {
    overlayRef.current?.remove();
    overlayRef.current = null;
  }, []);

  useEffect(() => removeOverlay, [removeOverlay]);

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const snapshot = splitConfigs(columnConfigsRef.current, allowFixedRef.current);
      dragZonesRef.current = snapshot;
      setDragZones(snapshot);
      setDragging(true);

      const activeId = String(event.active.id);
      const title = columnConfigsRef.current.find((config) => config.key === activeId)?.title ?? "";
      removeOverlay();
      const element = document.createElement("div");
      element.className = "dts-overlay";
      element.textContent = title;
      document.body.appendChild(element);
      overlayRef.current = element;
      const rect = event.active.rect.current.translated ?? event.active.rect.current.initial;
      if (rect) positionOverlay(rect);
    },
    [positionOverlay, removeOverlay]
  );

  const handleDragMove = useCallback(
    (event: DragMoveEvent) => {
      const rect = event.active.rect.current.translated;
      if (rect) positionOverlay(rect);
    },
    [positionOverlay]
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
      setDragging(false);
      removeOverlay();

      const flattened = flattenZones(next, allowFixedRef.current);
      // 顺序 / 固定状态 / 显隐都没变就不打扰父组件, 省掉一次全表重渲染与持久化写入
      if (toSignature(flattened) === toSignature(columnConfigsRef.current)) return;
      onChange(flattened);
    },
    [onChange, removeOverlay]
  );

  const handleDragCancel = useCallback(() => {
    dragZonesRef.current = null;
    setDragZones(null);
    setDragging(false);
    removeOverlay();
  }, [removeOverlay]);

  const content = useMemo(
    () => (
      <div className="dts-panel" data-dragging={dragging}>
        <div className="dts-head">
          <span className="dts-title">列设置</span>
          <button type="button" className="dts-reset" onClick={onReset}>
            重置
          </button>
        </div>

        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          onDragStart={handleDragStart}
          onDragMove={handleDragMove}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div className="dts-body">
            {ZONE_IDS.filter((zoneId) => allowFixed || zoneId === "normal").map((zoneId) => (
              <ZoneArea
                key={zoneId}
                zoneId={zoneId}
                label={labels[zoneId]}
                items={working[zoneId]}
                onVisibleChange={handleVisibleChange}
              />
            ))}
          </div>
        </DndContext>

        <div className="dts-hint">{allowFixed ? "拖动调整顺序 · 拖到左右区域可固定" : "拖动调整顺序"}</div>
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
      handleDragMove,
      dragging,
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
