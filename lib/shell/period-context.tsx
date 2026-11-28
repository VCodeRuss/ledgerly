"use client";
import { createContext, useContext } from "react";
import type { Period } from "./navigation";
export const PeriodContext = createContext<Period>("This month");
export function useGlobalPeriod() { return useContext(PeriodContext); }
