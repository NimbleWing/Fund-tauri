import type { ReactNode } from 'react';

export type ValueType = number | string | ReadonlyArray<number | string>;
export type NameType = number | string;

export type Formatter<TValue extends ValueType = ValueType, TName extends NameType = NameType> = (
  value: TValue | undefined,
  name: TName | undefined,
  item: unknown,
  index: number,
  payload: ReadonlyArray<unknown>
) => [ReactNode, TName] | ReactNode;

export interface PieLabelProps {
  cx?: number;
  cy?: number;
  midAngle?: number;
  innerRadius?: number;
  outerRadius?: number;
  percent?: number;
  index?: number;
  name?: string;
  value?: number;
}

export type PieLabelRenderer = (props: PieLabelProps) => ReactNode;
