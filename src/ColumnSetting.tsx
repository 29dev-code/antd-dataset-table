import { SettingOutlined } from "@ant-design/icons";
import { Button, Checkbox, Popover } from "antd";
import type { ColumnItem } from "antd-draggable-table";
import { DraggableTable } from "antd-draggable-table";
import React, { useEffect, useMemo, useRef } from "react";
import type { ColumnConfig } from "./types";

interface ColumnSettingProps {
  columnConfigs: ColumnConfig[];
  onChange: (items: ColumnConfig[]) => void;
  onReset: () => void;
}

const ColumnSetting: React.FC<ColumnSettingProps> = ({ columnConfigs, onChange, onReset }) => {
  // useMemo dep 为 [], 内部 Checkbox.onChange 用 ref 读取最新值而不必重建 tableColumns
  const columnConfigsRef = useRef(columnConfigs);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    columnConfigsRef.current = columnConfigs;
  }, [columnConfigs]);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const tableColumns = useMemo<ColumnItem<ColumnConfig>[]>(
    () => [
      {
        key: "title",
        title: "字段",
        dataIndex: "title",
        render: ({ record }) => record.title,
      },
      {
        key: "visible",
        title: "显示",
        dataIndex: "visible",
        width: 60,
        align: "center",
        render: ({ record, index }) => (
          <Checkbox
            checked={record.visible}
            onChange={(event) => {
              const newConfigs = [...columnConfigsRef.current];
              newConfigs[index] = { ...newConfigs[index], visible: event.target.checked };
              onChangeRef.current(newConfigs);
            }}
          />
        ),
      },
    ],
    []
  );

  const content = useMemo(
    () => (
      <div style={{ width: 240 }}>
        <DraggableTable<ColumnConfig>
          rowKey="key"
          columns={tableColumns}
          dataSource={columnConfigs}
          size="small"
          scroll={{ x: "max-content", y: 360 }}
          onDrag={(items: ColumnConfig[]) => onChange(items)}
        />
        <Button type="primary" block style={{ marginTop: 12 }} onClick={onReset}>
          重置
        </Button>
      </div>
    ),
    [tableColumns, columnConfigs, onChange, onReset]
  );

  return (
    <Popover content={content} placement="topRight" trigger="click" destroyOnHidden={true}>
      <Button type="default" icon={<SettingOutlined />} />
    </Popover>
  );
};

export default ColumnSetting;
