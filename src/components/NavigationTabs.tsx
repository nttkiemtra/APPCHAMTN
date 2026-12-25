import React from 'react';
import {
  Camera,
  ClipboardList,
  BarChart3,
  FileSpreadsheet,
  Settings,
  ShieldCheck,
  Users
} from 'lucide-react';
import { Language } from '../types';

export type TabType = 'scanner' | 'history' | 'analytics' | 'templates' | 'answerKeys' | 'security' | 'members';

interface NavigationTabsProps {
  currentTab: TabType;
  onTabChange: (tab: TabType) => void;
  gradedCount: number;
  membersExpiringCount?: number;
  language: Language;
  variant?: 'bar' | 'inline';
}

export const NavigationTabs: React.FC<NavigationTabsProps> = ({
  currentTab,
  onTabChange,
  gradedCount,
  membersExpiringCount = 0,
  language,
  variant = 'bar'
}) => {
  const isVi = language === 'vi';
  const isInline = variant === 'inline';

  const tabItems: { id: TabType; label: string; icon: React.ReactNode; badge?: number; alertBadge?: boolean }[] = [
    {
      id: 'scanner',
      label: isVi ? 'Soi Chấm' : 'Scanner',
      icon: <Camera className="w-3.5 h-3.5 shrink-0" />
    },
    {
      id: 'history',
      label: isVi ? 'Sổ Điểm' : 'Roster',
      icon: <ClipboardList className="w-3.5 h-3.5 shrink-0" />,
      badge: gradedCount
    },
    {
      id: 'analytics',
      label: isVi ? 'Phổ Điểm' : 'Analytics',
      icon: <BarChart3 className="w-3.5 h-3.5 shrink-0" />
    },
    {
      id: 'templates',
      label: isVi ? 'Mẫu Phiếu' : 'Templates',
      icon: <FileSpreadsheet className={isInline ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} />
    },
    {
      id: 'answerKeys',
      label: isVi ? 'Đáp Án' : 'Keys',
      icon: <Settings className="w-3.5 h-3.5 shrink-0" />
    },
    {
      id: 'members',
      label: isVi ? 'Thành Viên' : 'Members',
      icon: <Users className="w-3.5 h-3.5 shrink-0" />,
      badge: membersExpiringCount > 0 ? membersExpiringCount : undefined,
      alertBadge: membersExpiringCount > 0
    },
    {
      id: 'security',
      label: isVi ? 'Bảo Mật' : '2FA',
      icon: <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
    }
  ];

  const navContent = (
    <nav
      className={
        isInline
          ? 'flex items-center gap-0.5 xl:gap-1 text-[11px] font-semibold whitespace-nowrap overflow-x-auto no-scrollbar'
          : 'flex gap-2 lg:gap-1.5 text-xs font-semibold whitespace-nowrap py-1.5 lg:py-1'
      }
    >
      {tabItems.map(tab => {
        const isActive = currentTab === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={
              isInline
                ? `min-h-[28px] py-1 px-1.5 xl:px-2.5 rounded-lg transition flex items-center gap-1 shrink-0 ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-sm ring-1 ring-indigo-400'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/90'
                  }`
                : `min-h-[42px] lg:min-h-[28px] py-1.5 lg:py-1 px-3 lg:px-2.5 rounded-xl lg:rounded-lg transition flex items-center gap-1.5 shrink-0 ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-sm ring-1 ring-indigo-400'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                  }`
            }
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge > 0 && (
              <span
                className={
                  isInline
                    ? `ml-0.5 text-[10px] font-extrabold px-1 py-0.5 rounded leading-none tabular-nums ${
                        tab.alertBadge
                          ? 'bg-amber-400 text-slate-950 font-black'
                          : isActive
                          ? 'bg-white text-indigo-900'
                          : 'bg-slate-800 text-indigo-200 border border-slate-700'
                      }`
                    : `ml-0.5 text-[11px] font-extrabold px-1.5 py-0.5 rounded-md tabular-nums ${
                        tab.alertBadge
                          ? 'bg-amber-400 text-slate-950 font-black'
                          : isActive
                          ? 'bg-white text-indigo-900'
                          : 'bg-slate-800 text-indigo-200 border border-slate-700'
                      }`
                }
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  if (isInline) {
    return navContent;
  }

  return (
    <div className="bg-slate-900 border-b border-slate-800 overflow-x-auto no-scrollbar">
      <div className="max-w-7xl mx-auto px-2 sm:px-6">{navContent}</div>
    </div>
  );
};
