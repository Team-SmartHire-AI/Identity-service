export interface CandidateSummary {
  id: string;
  name: string;
  role: 'CANDIDATE';
  status: 'ACTIVE';
}

export interface ICandidateAccountService {
  getCurrent(token: string): Promise<CandidateSummary>;
}
