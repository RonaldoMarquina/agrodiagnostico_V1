import sys
import unittest
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts'))
from report_v150_rejection import CLASSES, EARLY, LATE, HEALTHY, OTHER, choose, matrix, metrics, replay


class RejectionPolicyTests(unittest.TestCase):
    def test_separates_rejection_winner_from_low_confidence(self):
        for code in (HEALTHY, OTHER):
            self.assertEqual(replay(dict(argmax=code,confidence=.99),.45),'REJECT_CLASS_ARGMAX')
        self.assertEqual(replay(dict(argmax=LATE,confidence=.44),.45),'BELOW_THRESHOLD')
        self.assertEqual(replay(dict(argmax=EARLY,confidence=.45),.45),EARLY)

    def test_denominators_include_abstentions_and_false_publications(self):
        pred = [dict(truth=t,argmax=p,confidence=c) for t,p,c in zip(CLASSES,(EARLY,LATE,EARLY,OTHER),(.45,.44,.8,.9))]
        m = metrics(matrix(pred,.45))
        self.assertEqual(m['recall'],[1,0])
        self.assertEqual(m['coverage'],[1,2])
        self.assertEqual(m['selective_errors'],[0,1])
        self.assertEqual(m['all_errors'],[1,2])
        self.assertAlmostEqual(m['f1_macro'],1/3)

    def test_unsafe_threshold_is_ineligible_despite_fewer_false_diagnoses(self):
        unsafe=dict(recall=[.749,.97],balanced_false=0,coverage=[90,100])
        safe=dict(recall=[.75,.85],balanced_false=.10,coverage=[85,100])
        self.assertIsNone(choose([(.8,unsafe)],[.8,.9]))
        self.assertEqual(choose([(.5,safe),(.8,unsafe)],[.8,.9]),.5)
