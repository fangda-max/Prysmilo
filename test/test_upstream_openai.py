from __future__ import annotations

import unittest
from unittest import mock

from services.upstream_openai import UpstreamOpenAIClient


class UpstreamOpenAIClientTests(unittest.TestCase):
    def test_remote_url_result_is_saved_to_local_url(self):
        with mock.patch(
            "services.upstream_openai._save_remote_image_url",
            return_value="http://local.test/images/2026/06/06/result.png",
        ) as save_remote:
            payload = UpstreamOpenAIClient._format_image_response(
                {
                    "created": 123,
                    "data": [
                        {
                            "url": "https://upstream.example/result.png",
                            "revised_prompt": "cat",
                        }
                    ],
                },
                prompt="cat",
                response_format="url",
                base_url="http://local.test",
            )

        self.assertEqual(payload["data"][0]["url"], "http://local.test/images/2026/06/06/result.png")
        save_remote.assert_called_once_with("https://upstream.example/result.png", "http://local.test")


if __name__ == "__main__":
    unittest.main()
