"use client";
import {createContext,useContext,type ReactNode} from "react";
import {defaultDisplayPreferences,formatDisplayDate,type DisplayPreferences} from "./display-preferences";
import type {Theme} from "./preferences";
export const WorkspaceThemeContext=createContext<Theme>("system");
const DisplayContext=createContext<DisplayPreferences>(defaultDisplayPreferences);
export function DisplayPreferencesProvider({value,children}:{value:DisplayPreferences;children:ReactNode}) {return <DisplayContext.Provider value={value}>{children}</DisplayContext.Provider>;}
export function useDisplayPreferences(){return useContext(DisplayContext);}
export function useDateLabels(){const {dateFormat}=useDisplayPreferences();return {dateLabel:(day:string|null|undefined)=>formatDisplayDate(day,dateFormat),shortDateLabel:(day:string)=>formatDisplayDate(day,dateFormat,{short:true}),weekdayDateLabel:(day:string)=>formatDisplayDate(day,dateFormat,{weekday:true})};}
