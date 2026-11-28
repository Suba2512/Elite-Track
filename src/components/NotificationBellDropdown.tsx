import React, { useState, useRef, useEffect } from 'react';
import { Bell, CheckCheck, Sparkles, Zap, Trophy, MessageSquare, ExternalLink, ShieldCheck, X } from 'lucide-react';
import { ActivityNotification, StudentTab, AdminTab } from '../types';

interface NotificationBellDropdownProps {
  role: 'student' | 'admin';
  notifications: ActivityNotification[];
  onMarkAllRead: () => void;
  onNavigateStudentTab?: (tab: StudentTab) => void;
  onNavigateAdminTab?: (tab: AdminTab) => void;
  onTriggerToast?: (type: 'success' | 'info' | 'error', title: string, message?: string) => void;
}

export const NotificationBellDropdown: React.FC<NotificationBellDropdownProps> = ({
  role,
  notifications,
  onMarkAllRead,
  onNavigateStudentTab,
  onNavigateAdminTab,
  onTriggerToast,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click or escape
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  // Specific role notifications
  const mentorSpecificNotifications: ActivityNotification[] = [
    {
      id: 'mentor-notif-1',
      title: 'New Student Registration',
      message: 'Ananya Sharma (717822P101 · AI & DS) registered and linked LeetCode (248) & GitHub (12 repos).',
      timestamp: '15m ago',
      timeBucket: 'today',
      type: 'milestone',
      unread: true,
      actionTab: 'students' as any,
    },
    {
      id: 'mentor-notif-2',
      title: 'Command Submission Received',
      message: 'Karthik Raja submitted solution for “Dynamic Programming: Grid & Knapsack”. Passed 8/8 tests.',
      timestamp: '1h ago',
      timeBucket: 'today',
      type: 'command',
      unread: true,
      actionTab: 'issue-command' as any,
    },
    {
      id: 'mentor-notif-3',
      title: 'Opportunity Awaiting Verification',
      message: 'Flipkart GRiD 7.0 Robotics & Software Track is queued for placement cell review and WhatsApp broadcast.',
      timestamp: '3h ago',
      timeBucket: 'today',
      type: 'opportunity',
      unread: false,
      actionTab: 'opportunities-pipeline' as any,
    },
  ];

  const activeList = role === 'admin' ? mentorSpecificNotifications : notifications;
  const unreadCount = activeList.filter((n) => n.unread).length;

  const handleNotificationClick = (item: ActivityNotification) => {
    item.unread = false;
    setIsOpen(false);

    if (role === 'student' && onNavigateStudentTab && item.actionTab) {
      onNavigateStudentTab(item.actionTab);
    } else if (role === 'admin' && onNavigateAdminTab && item.actionTab) {
      onNavigateAdminTab(item.actionTab as any);
    }

    if (onTriggerToast) {
      onTriggerToast('info', item.title, 'Navigating to section...');
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'command':
        return <Zap className="w-4 h-4 text-[#1F4959] dark:text-[#CFE0E3]" />;
      case 'opportunity':
        return <Sparkles className="w-4 h-4 text-[#C9825B]" />;
      case 'whatsapp':
        return <MessageSquare className="w-4 h-4 text-[#2E6F5E]" />;
      default:
        return <Trophy className="w-4 h-4 text-[#D9A441]" />;
    }
  };

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      {/* Top-Right Bell Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={isOpen}
        className="relative p-2 rounded-xl bg-white/60 dark:bg-white/10 hover:bg-[#1F4959] hover:text-white transition-all min-h-[36px] min-w-[36px] flex items-center justify-center border border-[#1F4959]/10 shadow-sm"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#C9825B] text-white text-[10px] font-bold flex items-center justify-center animate-pulse shadow-sm">
            {unreadCount}
          </span>
        )}
      </button>

      {/* Notification Dropdown Popover */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Notification center"
          className="absolute right-0 mt-2.5 w-80 sm:w-96 glass-modal rounded-3xl p-4 border border-[#1F4959]/15 dark:border-white/15 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-[#1F4959]/10 dark:border-white/10">
            <div className="flex items-center gap-2">
              <h4 className="font-serif-display font-bold text-sm text-[#1F4959] dark:text-[#F6F1E9]">
                {role === 'admin' ? 'Faculty Alerts' : 'Student Notifications'}
              </h4>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#C9825B]/15 text-[#C9825B] text-[10px] font-bold">
                  {unreadCount} New
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onMarkAllRead();
                  activeList.forEach((n) => (n.unread = false));
                  if (onTriggerToast) onTriggerToast('info', 'All Marked as Read');
                }}
                className="text-[11px] font-semibold text-[#5C7C89] hover:text-[#1F4959] dark:hover:text-white flex items-center gap-1 transition-colors"
                title="Mark all notifications as read"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark Read</span>
              </button>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-[#5C7C89] hover:text-[#1F4959] dark:hover:text-white p-1 rounded-lg"
                aria-label="Close notification panel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* List of Notifications */}
          <div className="py-2 space-y-2 max-h-[380px] overflow-y-auto">
            {activeList.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#5C7C89]">
                <ShieldCheck className="w-8 h-8 text-[#2E6F5E] mx-auto mb-2 opacity-80" />
                <p className="font-semibold text-[#1F4959] dark:text-[#CFE0E3]">All caught up!</p>
                <p className="mt-1">No unread alerts or directives at this time.</p>
              </div>
            ) : (
              activeList.map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleNotificationClick(item)}
                  className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 ${
                    item.unread
                      ? 'bg-white/80 dark:bg-white/10 border-[#C9825B]/30 hover:border-[#C9825B]'
                      : 'bg-white/40 dark:bg-white/5 border-transparent hover:bg-white/70 dark:hover:bg-white/10'
                  }`}
                >
                  <div className="p-2 rounded-xl bg-[#1F4959]/5 dark:bg-white/10 shrink-0 mt-0.5">
                    {getIcon(item.type)}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-bold text-[#1F4959] dark:text-[#F6F1E9] truncate">
                        {item.title}
                      </p>
                      {item.unread && (
                        <span className="w-2 h-2 rounded-full bg-[#C9825B] shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#5C7C89] dark:text-[#89A7B3] leading-snug line-clamp-2 mt-0.5">
                      {item.message}
                    </p>
                    <div className="flex items-center justify-between mt-1.5 pt-1 border-t border-black/5 dark:border-white/5 text-[10px] text-[#5C7C89]">
                      <span>{item.timestamp}</span>
                      <span className="text-[#C9825B] font-semibold flex items-center gap-0.5 hover:underline">
                        <span>View</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer */}
          <div className="pt-2 border-t border-[#1F4959]/10 dark:border-white/10 text-center">
            <span className="text-[10px] text-[#5C7C89]">
              {role === 'admin'
                ? 'Faculty & Placement Cell Central Notification Feed'
                : 'Directives & Opportunities synched with WhatsApp'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
