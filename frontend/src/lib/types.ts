export type Severity = 'Error' | 'Warning' | 'Info';
export type ScanStatus = 'Pending' | 'Running' | 'Completed' | 'Failed';
export type FindingStatus = 'Open' | 'Resolved' | 'Ignored';
export type AiStatus = 'Pending' | 'Completed' | 'Failed' | null;

export interface Project {
  id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  scan_count?: number;
  latest_scan_status?: ScanStatus | null;
  latest_scan_at?: string | null;
  open_findings_count?: number;
}

export interface Scan {
  id: string;
  project_id: string;
  project_name?: string;
  status: ScanStatus;
  original_filename: string;
  file_size_bytes: number;
  semgrep_config: string;
  findings_count: number;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface AiInsight {
  id: string;
  finding_id: string;
  provider: string;
  model: string;
  status: 'Pending' | 'Completed' | 'Failed';
  explanation: string | null;
  why_dangerous: string | null;
  attack_scenario: string | null;
  impact: string | null;
  fixed_code: string | null;
  fix_rationale: string | null;
  error_message: string | null;
  updated_at: string;
}

export interface Finding {
  id: string;
  scan_id: string;
  project_id: string;
  project_name?: string;
  rule_id: string;
  title: string;
  severity: Severity;
  file_path: string;
  line_number: number;
  end_line: number;
  description: string;
  code_snippet: string;
  snippet_start_line: number;
  status: FindingStatus;
  fingerprint: string;
  created_at: string;
  updated_at: string;
  ai_status: AiStatus;
  ai_provider?: string | null;
  ai_model?: string | null;
  ai_explanation?: string | null;
  why_dangerous?: string | null;
  attack_scenario?: string | null;
  impact?: string | null;
  ai_suggested_fix?: string | null;
  fix_rationale?: string | null;
  ai_error?: string | null;
}

export interface DashboardStats {
  totals: {
    projects: number;
    scans: number;
    completed_scans: number;
    failed_scans: number;
    active_scans: number;
    vulnerabilities: number;
    open_vulnerabilities: number;
  };
  severity_breakdown: Record<Severity, number>;
  status_breakdown: Record<FindingStatus, number>;
  recent_scans: Scan[];
  recent_findings: Finding[];
}
