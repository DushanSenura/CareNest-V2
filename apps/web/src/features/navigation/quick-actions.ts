'use client';

import {
  Building,
  Building2,
  ClipboardList,
  type LucideIcon,
  MapPin,
  MessageCircleQuestion,
  UserPlus,
} from 'lucide-react';
import { useUser } from '@/features/auth/session';

export interface QuickAction {
  label: string;
  href: string;
  icon: LucideIcon;
}

/** Creation shortcuts, offered only where the API would accept the request. */
export function useQuickActions(): QuickAction[] {
  const { user, can, href } = useUser();
  const { facility, branch } = user.assignment;
  const actions: (QuickAction | false)[] = [
    (can('staff.manage') || can('admin_accounts.manage')) && {
      label: 'New account',
      href: `${href('users')}?new=account`,
      icon: UserPlus,
    },
    can('admissions.create') && {
      label: 'New application',
      href: `${href('admissions')}?new=application`,
      icon: ClipboardList,
    },
    can('admission_enquiries.manage') && {
      label: 'New enquiry',
      href: `${href('enquiries')}?new=enquiry`,
      icon: MessageCircleQuestion,
    },
    can('organizations.manage') && {
      label: 'New organization',
      href: `${href('organizations')}?new=organization`,
      icon: Building2,
    },
    can('facilities.manage') &&
      !facility &&
      !user.context.facility && {
        label: 'New facility',
        href: `${href('facilities')}?new=facility`,
        icon: Building,
      },
    can('branches.manage') &&
      !branch &&
      !user.context.branch && {
        label: 'New branch',
        href: `${href('facilities')}?new=branch`,
        icon: MapPin,
      },
  ];
  return actions.filter((action): action is QuickAction => !!action);
}
