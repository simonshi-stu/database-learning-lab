"""先学完浏览器课程，再完成下面 4 个独立练习。运行 python practice.py。"""
import unittest


def common_rooms(first, second):
    """返回两晚都空的房号，按升序，无重复。"""
    raise NotImplementedError


def deduct(stock, qty):
    """qty 必须为正整数。足够则返回 (True, 剩余)，否则 (False, 原库存)。"""
    raise NotImplementedError


def binary_search(values, target):
    """在非递减数组中，返回任一命中的下标；不存在则返回 -1。"""
    raise NotImplementedError


def two_sum(values, target):
    """返回两个不同下标，升序；无解时返回空列表。"""
    raise NotImplementedError


class Cases(unittest.TestCase):
    def test_rooms(self):
        self.assertEqual(common_rooms(["101","102","102"], ["103","102"]), ["102"])
        self.assertEqual(common_rooms(["101"], ["102"]), [])
        self.assertEqual(common_rooms([], ["102"]), [])

    def test_stock(self):
        self.assertEqual(deduct(1, 1), (True, 0))
        self.assertEqual(deduct(1, 2), (False, 1))
        with self.assertRaises(ValueError):
            deduct(1, 0)

    def test_binary(self):
        self.assertEqual(binary_search([10,20,30], 30), 2)
        self.assertIn(binary_search([1,2,2,3], 2), (1,2))
        self.assertEqual(binary_search([10,20,30], 25), -1)
        self.assertEqual(binary_search([], 10), -1)

    def test_two_sum(self):
        self.assertEqual(two_sum([3,3], 6), [0,1])
        self.assertEqual(two_sum([2,7,11], 9), [0,1])
        self.assertEqual(two_sum([3], 6), [])


if __name__ == "__main__":
    unittest.main()
