"""Backend routes with the AI provider replaced by a stub. Run: python -m unittest discover tests"""
import os
import sys
import unittest
from unittest import mock

os.environ['AI_API_KEY'] = 'test'
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'backend'))
import app as backend  # noqa: E402


class BackendTest(unittest.TestCase):
    def setUp(self):
        self.client = backend.app.test_client()
        backend.request_cache.clear()

    def post(self, path, body):
        return self.client.post(path, json=body)

    def test_subject_quiz_is_new_every_time(self):
        with mock.patch.object(backend, 'call_ai', side_effect=['first', 'second']) as ai:
            answers = [self.post('/generate-subject-quiz', {'subject': 'Calculus', 'count': 5}).get_json()['content'] for _ in range(2)]
        self.assertEqual(answers, ['first', 'second'])
        self.assertIn('EXACTLY 5', ai.call_args[0][0])

    def test_quiz_working_is_shown_after_the_answer(self):
        def question(n, working):
            return f'Question {n} [EASY]\nWhat is $x$?\n{working}A) 1\nB) 2\nC) 3\nD) 4\nCorrect Answer: B'
        ai_text = '\n\n'.join([question(1, 'Working: Halve $4$.\nSo $x = 2$.\n'), question(2, '**Working:** It is 2.\n'),
                               question(3, ''), 'Question 4 HARD\nWhat?\nWorking: cut off he'])
        with mock.patch.object(backend, 'call_ai', return_value=ai_text):
            content = self.post('/generate-subject-quiz', {'subject': 'Calculus'}).get_json()['content']
        first, second, third, fourth = content.split('\n\n')
        self.assertEqual(first, question(1, '') + '\nExplanation: Halve $4$. So $x = 2$.')
        self.assertEqual(second, question(2, '') + '\nExplanation: It is 2.')
        self.assertEqual(third, question(3, ''))
        self.assertNotIn('A)', fourth)  # incomplete, so the site leaves it out

    def test_notes_are_cached(self):
        with mock.patch.object(backend, 'call_ai', return_value='notes') as ai:
            for _ in range(2):
                self.assertEqual(self.post('/generate-notes', {'topic': 'Limits'}).status_code, 200)
        self.assertEqual(ai.call_count, 1)

    def test_bad_quiz_requests_are_refused(self):
        for body in ({}, {'subject': ''}, {'subject': 5}, {'subject': 'x' * 101}, {'subject': 'Calculus', 'count': 500},
                     {'subject': 'Calculus', 'count': True}, {'subject': 'Calculus', 'count': [5]}):
            self.assertEqual(self.post('/generate-subject-quiz', body).status_code, 400, body)

    def test_deeply_nested_json_is_refused(self):
        for path in ('/generate-notes', '/generate-subject-quiz', '/generate-presession-quiz'):
            response = self.client.post(path, data='[' * 15000, content_type='application/json')
            self.assertEqual(response.status_code, 400, path)

    def test_provider_errors_are_not_shown(self):
        with mock.patch.object(backend, 'call_ai', side_effect=backend.AIServiceError(401, 'secret detail')):
            response = self.post('/generate-subject-quiz', {'subject': 'Calculus'})
        self.assertEqual(response.status_code, 500)
        self.assertNotIn('secret', response.get_data(as_text=True))


if __name__ == '__main__':
    unittest.main()
