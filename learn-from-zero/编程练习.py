"""四个独立练习。只替换函数里的 raise NotImplementedError。

在本文件所在目录运行：python -m unittest -v 编程练习.py
Windows 也可运行：py -3 -m unittest -v 编程练习.py
题目附有输入和预期输出。未实现的题会报 NotImplementedError。
"""
import unittest


def common_rooms(first, second):
    """返回两晚都空的房号，按升序，无重复。

    >>> common_rooms(["202", "101", "101"], ["101", "202", "307"])
    ['101', '202']
    """
    raise NotImplementedError


def deduct(stock, qty):
    """qty 必须为正整数；布尔值、非整数、零和负数都应引发 ValueError。
    库存足够时返回 (True, 剩余库存)，不足时返回 (False, 原库存)。

    >>> deduct(5, 2)
    (True, 3)
    """
    raise NotImplementedError


def binary_search(values, target):
    """在非递减数组中，返回任一命中的下标；不存在则返回 -1。

    >>> binary_search([10, 20, 30], 20)
    1
    """
    raise NotImplementedError


def two_sum(values, target):
    """找出两项使它们的和等于 target，按升序返回两个不同下标；无解时返回空列表。

    >>> two_sum([8, 3, 5], 8)
    [1, 2]
    """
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

    def test_stock_invalid_quantity(self):
        for qty in (-1, 1.5, True, False):
            with self.subTest(qty=qty), self.assertRaises(ValueError):
                deduct(2, qty)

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
